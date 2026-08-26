# **RawNode Reactive — resources/assets/js/reactive/libs/directives-on-bind.js Documentation**

## **CHAPTER 5 — API Reference (Exhaustive)**

*(Production-Grade, Enterprise-Level Documentation)*

---

> Note
> This chapter documents **every public export** from `directives-on-bind.js`, strictly based on the module source. 

---

# **1. Export Surface Overview**

This module exports **8 public APIs**. Together they implement:

* a **non-blocking scheduler** (microtask / raf / idle)
* a per-element **cleanup registry** (`disposeOnBind`)
* an event system (`ron`) with **delegation + modifiers + reactive enable/disable**
* a binding system (`rbind`) with **pluggable binders**
* a legacy attribute scanner (`compileOnBind`) for back-compat

### **1.1 Full exports index**

| Export                   | Type     | Purpose                                                                            | Stable?                     |
| ------------------------ | -------- | ---------------------------------------------------------------------------------- | --------------------------- |
| `setNonBlockingMode`     | function | Configure how DOM/event work is queued (microtask / raf / idle)                    | ✅ Confirmed                 |
| `disposeOnBind`          | function | Runs and clears all disposers registered for an element                            | ✅ Confirmed (core contract) |
| `setEventDelegationRoot` | function | Configure default delegation root (defaults to `document`)                         | ✅ Confirmed                 |
| `registerEventModifier`  | function | Register/override event modifier wrappers (used by `ron`)                          | 🧪 Extension surface        |
| `ron`                    | function | Bind events with delegation, modifiers, debounce/throttle, reactive enable/disable | ✅ Confirmed (core contract) |
| `registerBinder`         | function | Register a custom binder for `rbind` keys                                          | 🧪 Extension surface        |
| `rbind`                  | function | Bind props/attrs/text/class/style/dataset/aria (reactively)                        | ✅ Confirmed (core contract) |
| `compileOnBind`          | function | Legacy scan for `r-on*` / `r-bind*` attributes                                     | ⚠️ Legacy/back-compat       |

---

# **2. Shared Contracts & Runtime Assumptions**

Before diving into each export, there are two **important runtime assumptions** this module makes.

## **2.1 External dependency: `rxEffect`**

The module calls `rxEffect(fn, deps?)` to create reactive effects, and expects it to return a **disposer function** you can call to stop the effect. 

### ✅ Confirmed by usage

* `const stop = rxEffect(() => { ... }, [deps])`
* cleanup is performed by calling the returned function: `stop()`

> Warning
> This module does **not** import `rxEffect`. It must exist in the module scope (bundler injection) or on `globalThis` (depending on how you package/compile).

### Practical integration (recommended)

If you use RawNode’s `effect-shim.js`, you can map:

* `rxEffect → effect`
* `isSignal → isSignal`

Because JavaScript ignores extra args, `effect(fn)` can safely accept `(fn, deps)` and just ignore `deps`.

```js
import { effect, isSignal } from "./effect-shim.js";
import { ron, rbind } from "./directives-on-bind.js";

// Bridge required globals (one-time setup)
globalThis.rxEffect = effect;
globalThis.isSignal = isSignal;
```

`effect-shim.js` exposes both `effect` and `isSignal`. 

## **2.2 External dependency: `isSignal` (optional but supported)**

The module checks `isSignal && isSignal(x)` in several places. If present, it is used to decide whether:

* `spec.handler` should be invoked as a signal to obtain a function
* `spec.when` should be invoked as a signal to obtain a boolean

If you don’t provide `isSignal`, the module still works for many cases, but you lose signal-aware behavior for `spec.handler` / `spec.when`. 

RawNode’s ecosystem also provides an `isSignal` helper. 

---

# **3. `setNonBlockingMode(mode)`**

Configure how this module flushes its internal **non-blocking queue** used by:

* `ron(...)` attachment/detachment work
* `rbind(...)` DOM writes (class/style/text/props/attrs)

### **Signature**

```js
setNonBlockingMode(mode)
```

### **Parameters**

| Param  | Type                                    | Required | Meaning                                                                |
| ------ | --------------------------------------- | -------- | ---------------------------------------------------------------------- |
| `mode` | `"microtask" \| "raf" \| "idle" \| any` | yes      | Select scheduling strategy (invalid values fall back to `"microtask"`) |

### **Behavior**

* Default mode is `"microtask"`.
* Valid modes:

  * `"microtask"`: flush via `queueMicrotask` (or Promise fallback)
  * `"raf"`: schedule via `requestAnimationFrame(() => queueMicrotask(flush))`
  * `"idle"`: uses `requestIdleCallback(flush, { timeout: 16 })` **only if available**
    otherwise it falls back to `"microtask"`. 

The internal flusher processes tasks with a small time budget (default ~7ms, or `deadline.timeRemaining()` when in idle mode). If work remains, it schedules another tick. 

### **Return value**

* `void`

### **Side effects**

* Changes the scheduling mode for **all subsequent** queued DOM/event work in this module.

### **Throws**

* Never intentionally (invalid input is coerced to `"microtask"`). 

### **Runtime environment**

* Browser-first. Works anywhere that supports microtasks; `"idle"` requires `requestIdleCallback`.

### **Examples**

#### Example A — Prefer idle-time updates for heavy pages

```js
import { setNonBlockingMode } from "./directives-on-bind.js";

setNonBlockingMode("idle"); // falls back to "microtask" if rIC is unavailable
```

#### Example B — Align flushes to frames

```js
import { setNonBlockingMode } from "./directives-on-bind.js";

setNonBlockingMode("raf");
```

> Tip
> Set this once at app startup. It affects *both* event binding (`ron`) and DOM updates (`rbind`), because both flow through the same internal queue. 

---

# **4. `disposeOnBind(el)`**

Runs and clears **every cleanup function** registered for a given element via internal `pushDispose(...)`.

This is the module’s core cleanup primitive: it’s how you stop effects, detach listeners, and clear timers.

### **Signature**

```js
disposeOnBind(el)
```

### **Parameters**

| Param | Type      | Required | Meaning                                                   |
| ----- | --------- | -------- | --------------------------------------------------------- |
| `el`  | `Element` | yes      | The element whose registered disposers should be executed |

### **Behavior**

* Looks up `el` in an internal `WeakMap<Element, Function[]>`.
* Executes each disposer in insertion order.
* Swallows disposer errors (each disposer call is wrapped in `try/catch`).
* Deletes the element entry from the registry. 

### **Return value**

* `void`

### **Side effects**

* Detaches event listeners registered through `ron(...)` for that element
* Stops reactive effects started by `ron(...)` / `rbind(...)`
* Clears debounce timers created for that element’s handlers (via internal timer cleanup) 

### **Throws**

* No (errors inside disposers are swallowed). 

### **Runtime environment**

* DOM/Element environment expected.

### **Examples**

#### Example A — Dispose bindings when removing a node

```js
import { rbind, disposeOnBind } from "./directives-on-bind.js";

const el = document.querySelector("#title");
rbind(el, "textContent", () => "Hello");

el.remove();
disposeOnBind(el); // stops reactive work & detaches listeners registered for el
```

#### Example B — Pair with a component-style “unmount()”

```js
import { ron, rbind, disposeOnBind } from "./directives-on-bind.js";

export function mountCounter(root, count) {
  const btn = root.querySelector("button");
  const out = root.querySelector(".value");

  ron(btn, "click", () => count.set((c) => c + 1));
  rbind(out, "textContent", () => String(count()));

  return () => {
    disposeOnBind(btn);
    disposeOnBind(out);
  };
}
```

> Warning
> `disposeOnBind(el)` disposes **only that element**, not its descendants. If you bind multiple nodes, dispose each one (or use `compileOnBind` which returns a subtree unbinder). 

---

# **5. `setEventDelegationRoot(root)`**

Configure the default root used by `ron(...)` for **delegated events** and **outside listeners**.

### **Signature**

```js
setEventDelegationRoot(root)
```

### **Parameters**

| Param  | Type                                       | Required | Meaning                                                                  |
| ------ | ------------------------------------------ | -------- | ------------------------------------------------------------------------ |
| `root` | `Element \| Document \| null \| undefined` | yes      | Sets the default delegation root (falls back to `document` if available) |

### **Behavior**

* Sets an internal `DEFAULT_ROOT`.
* If `root` is falsy, it falls back to `document` (if defined), else `null`.
* Returns the effective root. 

### **Return value**

* `Element | Document | null` (effective root)

### **Side effects**

* Changes where delegated listeners are attached (for future bindings).

### **Throws**

* No explicit throws.

### **Runtime environment**

* Browser/DOM expected. (Uses `document` if available.) 

### **Examples**

#### Example A — Delegate within an app container instead of whole document

```js
import { setEventDelegationRoot } from "./directives-on-bind.js";

const appRoot = document.getElementById("app");
setEventDelegationRoot(appRoot);
```

#### Example B — Reset to document

```js
import { setEventDelegationRoot } from "./directives-on-bind.js";

setEventDelegationRoot(null); // uses document if available
```

> Warning
> Internally, delegated listeners are cached **per (capture|type)** and **per root**, but when the root changes the old root listener is not explicitly removed. In practice: **set the delegation root once**, early, and keep it stable. 

---

# **6. `registerEventModifier(name, wrap)`**

Register (or override) an event modifier wrapper used by `ron(...)`.

### **Signature**

```js
registerEventModifier(name, wrap)
```

### **Parameters**

| Param  | Type                                       | Required | Meaning                                                                          |
| ------ | ------------------------------------------ | -------- | -------------------------------------------------------------------------------- |
| `name` | `string`                                   | yes      | Modifier name (e.g. `"stop"`, `"prevent"`, `"self"`)                             |
| `wrap` | `(handler, options, el) => (event) => any` | yes      | Higher-order wrapper that receives the current handler and returns a new handler |

### **Behavior**

* If `name` is truthy and `wrap` is a function, it stores it in an internal `Map` of modifiers. 
* Built-in modifiers are installed by default:

  * `"stop"`, `"prevent"`, `"self"`, `"outside"`
  * `"key"`, `"code"`, `"button"`
  * `"meta"`, `"alt"`, `"shift"`, `"ctrl"` 

### **Return value**

* `void`

### **Side effects**

* Changes how future `ron(...)` handlers are wrapped.

### **Throws**

* No explicit throws (invalid inputs are ignored).

### **Runtime environment**

* Browser-first (modifiers typically rely on DOM events).

### **Important limitation (code-truth)**

> Warning
> Although the modifier registry is generic, `ron(...)` only forwards a fixed set of options into its internal `opt` object (`stop/prevent/self/outside/meta/alt/shift/ctrl/key/code/button/...`).
> That means **brand-new modifier names cannot be enabled via `ron(..., { myMod: true })`** in the current implementation, because `opt` never includes `myMod`.
> Practically: use `registerEventModifier` to **override built-in modifiers**, not to invent new option flags. 

### **Examples**

#### Example A — Override `"prevent"` to only prevent default on left-click

```js
import { registerEventModifier } from "./directives-on-bind.js";

registerEventModifier("prevent", (h) => (e) => {
  if (e.button === 0) e.preventDefault();
  return h(e);
});
```

#### Example B — Override `"outside"` to treat shadow-DOM composed paths differently

```js
import { registerEventModifier } from "./directives-on-bind.js";

registerEventModifier("outside", (h, _o, el) => (e) => {
  const path = typeof e.composedPath === "function" ? e.composedPath() : [];
  const top = path[0] || e.target;
  if (el && top && !el.contains(top)) return h(e);
});
```

---

# **7. `ron(el, type, handlerOrSpec)`**

The “r-on” binder: attach event handlers with:

* delegation (default)
* modifiers (`stop`, `prevent`, `self`, `outside`, key filters, etc.)
* throttle/debounce
* reactive handler replacement
* reactive enable/disable via `when`

### **Signature**

```js
ron(el, type, handlerOrSpec)
```

### **Parameters**

| Param           | Type                                          | Required | Meaning                                                |
| --------------- | --------------------------------------------- | -------- | ------------------------------------------------------ |
| `el`            | `Element`                                     | yes      | Target element                                         |
| `type`          | `string`                                      | yes      | Event type (e.g. `"click"`, `"input"`, `"keydown"`)    |
| `handlerOrSpec` | `Function \| Signal<Function> \| { ...spec }` | yes      | Handler function OR a spec object controlling behavior |

The module treats `handlerOrSpec` like:

* If it’s a function → `{ handler: handlerOrSpec }`
* Otherwise → `handlerOrSpec || {}` 

### **Return value**

* `void`

### **Cleanup model**

`ron(...)` **does not return an unsubscribe**.

To clean up, you call:

```js
disposeOnBind(el)
```

`ron(...)` registers multiple disposers under the element, including listener removal and timer cleanup. 

---

## **7.1 Spec object reference (exhaustive)**

If you pass a spec object, it may contain:

| Option         | Type                                  |        Default | Meaning                                            | Notes                                                                                         |
| -------------- | ------------------------------------- | -------------: | -------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `handler`      | `Function \| Signal<Function> \| any` |    `undefined` | Event handler function (or a signal producing one) | If not a function, the listener is not attached                                               |
| `when`         | `boolean \| Signal<boolean> \| any`   |         `true` | Whether the handler is enabled                     | If `when` becomes falsy, handler is detached (work is scheduled)                              |
| `once`         | `boolean`                             |        `false` | Run once                                           | For delegated mode, implemented by removing the element from the target set after first call  |
| `passive`      | `boolean \| null \| undefined`        |        depends | Listener passive mode                              | Default is `true` for `touchstart/touchmove/wheel/pointermove`, else `false`                  |
| `capture`      | `boolean`                             |        `false` | Listener capture phase                             | For delegated listeners, capture affects which root listener is installed                     |
| `delegate`     | `boolean`                             |         `true` | Enable delegation                                  | Delegation is **on by default** unless `delegate === false`                                   |
| `delegateRoot` | `Element \| Document`                 | `DEFAULT_ROOT` | Override root for this listener                    | **Keep stable** per event type; changing roots can accumulate root listeners                  |
| `stop`         | `boolean`                             |        `false` | Calls `e.stopPropagation()`                        | Applied before underlying handler runs                                                        |
| `prevent`      | `boolean`                             |        `false` | Calls `e.preventDefault()`                         | Applied before underlying handler runs                                                        |
| `self`         | `boolean`                             |        `false` | Only fire if `e.target === el`                     | Note: compares direct `target`, not `currentTarget`                                           |
| `outside`      | `boolean`                             |        `false` | Only fire if the event target is outside `el`      | When enabled, listener is attached to root (non-delegated) with `capture:false`               |
| `key`          | `string`                              |    `undefined` | Only fire if `e.key === key`                       | Applied as an explicit filter                                                                 |
| `code`         | `string`                              |    `undefined` | Only fire if `e.code === code`                     | Applied as an explicit filter                                                                 |
| `button`       | `0 \| 1 \| 2`                         |    `undefined` | Only fire if `e.button === button`                 | Applies to mouse/pointer events                                                               |
| `meta`         | `boolean`                             |        `false` | Require `e.metaKey === true`                       | There is **no “require false”** mode; false means “don’t filter”                              |
| `alt`          | `boolean`                             |        `false` | Require `e.altKey === true`                        | Same filtering behavior as `meta`                                                             |
| `shift`        | `boolean`                             |        `false` | Require `e.shiftKey === true`                      | Same filtering behavior as `meta`                                                             |
| `ctrl`         | `boolean`                             |        `false` | Require `e.ctrlKey === true`                       | Same filtering behavior as `meta`                                                             |
| `throttleMs`   | `number`                              |            `0` | Throttle calls to at most once per interval        | Uses `Date.now()` based gating                                                                |
| `debounceMs`   | `number`                              |            `0` | Debounce calls until idle                          | Uses `setTimeout`; timers cleaned on detach                                                   |

---

## **7.2 Delegation behavior**

By default, `ron(...)` uses delegation:

* a single `addEventListener(type, listener, {capture, passive})` is installed on the **root**
* each element with a handler is tracked in a `targets` `Set`
* on event dispatch, it walks the composed path (or parent chain fallback) and fires the handler for matching targets 

This scales extremely well for large lists.

> Note
> Delegation is “opt-out”: `delegate !== false` means delegation is enabled. 

---

## **7.3 Edge cases & gotchas (important)**

> Warning
> **Binding work is scheduled**, not immediate. `ron(...)` calls `scheduleBind(() => attach(...))`, and that queue flushes asynchronously. If you bind and immediately dispatch an event in the same synchronous tick, your handler may not yet be attached. 

> Warning
> Combining `outside: true` with `stop` / `prevent` will call `stopPropagation()` / `preventDefault()` **before** the outside-check runs (because wrappers are applied in sequence, and `stop/prevent` wrap the outside wrapper). This means clicks *inside* the element may still get stopped/prevented. 

---

## **7.4 Examples**

### Example A — Basic click binding (delegated by default)

```html
<button id="save">Save</button>

<script type="module">
  import { effect, isSignal } from "./effect-shim.js";
  import { ron } from "./directives-on-bind.js";

  globalThis.rxEffect = effect;
  globalThis.isSignal = isSignal;

  const btn = document.getElementById("save");

  ron(btn, "click", () => {
    console.log("clicked", btn.id);
  });
</script>
```

### Example B — Reactive enable/disable via `when`

```js
import { signal, effect, isSignal } from "./effect-shim.js";
import { ron, disposeOnBind } from "./directives-on-bind.js";

globalThis.rxEffect = effect;
globalThis.isSignal = isSignal;

const enabled = signal(true);

const el = document.querySelector("#danger");

ron(el, "click", {
  when: enabled, // reactive toggle
  handler: () => console.log("enabled click"),
  prevent: true,
});

// Toggle later:
enabled.set(false);

// Cleanup:
disposeOnBind(el);
```

### Example C — Throttle + keyboard filter

```js
import { effect, isSignal } from "./effect-shim.js";
import { ron } from "./directives-on-bind.js";

globalThis.rxEffect = effect;
globalThis.isSignal = isSignal;

const input = document.querySelector("#search");

ron(input, "keydown", {
  handler: (e) => console.log("Enter pressed:", e.key),
  key: "Enter",
  throttleMs: 250,
});
```

### Example D — Outside click (modal close)

```js
import { effect, isSignal } from "./effect-shim.js";
import { ron, setEventDelegationRoot } from "./directives-on-bind.js";

globalThis.rxEffect = effect;
globalThis.isSignal = isSignal;

const modal = document.querySelector("#modal");

// Optional: set root once
setEventDelegationRoot(document);

ron(modal, "click", {
  outside: true,
  handler: () => modal.classList.remove("open"),
});
```

---

# **8. `registerBinder(matcher, binderFn)`**

Register a custom binder implementation used by `rbind(...)`.

### **Signature**

```js
registerBinder(matcher, binderFn)
```

### **Parameters**

| Param      | Type                                           | Required | Meaning                                              |
| ---------- | ---------------------------------------------- | -------- | ---------------------------------------------------- |
| `matcher`  | `string \| RegExp \| (key: string) => boolean` | yes      | Select which keys this binder handles                |
| `binderFn` | `(el, key, getValue, ctx) => disposerFn`       | yes      | Performs the binding; may return a disposer function |

### **Behavior**

* Binders are stored in an internal array.
* Lookup is done **from last to first**, so **the last registered binder wins**. 

### **Return value**

* `void`

### **Side effects**

* Changes binding behavior for future `rbind(...)` calls that match your matcher.

### **Throws**

* No explicit throws.

---

## **8.1 Binder function contract**

```ts
type BinderFn = (
  el: Element,
  key: string,
  getValue: () => any,
  ctx: object
) => void | (() => void);
```

Notes (code-truth):

* `getValue` is always a function (`rbind` normalizes `source` into a getter).
* `ctx` is currently passed as `{}` (empty object). 
* If you return a disposer, it will be stored and executed by `disposeOnBind(el)`.

---

## **8.2 Examples**

### Example A — Add support for `attr:data-*` convenience keys

```js
import { registerBinder, rbind } from "./directives-on-bind.js";

// Handle keys like: "data:user-id" -> attribute "data-user-id"
registerBinder((key) => key.startsWith("data:"), (el, key, get) => {
  const attr = "data-" + key.slice(5);

  const stop = rxEffect(() => {
    const v = get();
    // Use module's scheduling pattern (optional but recommended)
    // (We can't call scheduleBind directly; rbind does it internally,
    //  but in a custom binder you should do your own scheduling if needed.)
    if (v == null) el.removeAttribute(attr);
    else el.setAttribute(attr, String(v));
  }, [get]);

  return () => stop();
});

// Use it:
rbind(document.querySelector("#row"), "data:user-id", () => 123);
```

### Example B — Override the built-in `class` binder

Because binders are resolved from the end, you can override built-ins by registering later. 

```js
import { registerBinder, rbind } from "./directives-on-bind.js";

// Override "class" to always fully replace className
registerBinder("class", (el, _key, get) => {
  const stop = rxEffect(() => {
    const v = get();
    el.className = v == null ? "" : String(v);
  }, [get]);

  return () => stop();
});

// Now this uses your override:
rbind(document.querySelector("#box"), "class", () => "a b c");
```

> Tip
> Prefer narrow matchers (exact strings or tight regexes) to avoid accidentally intercepting unrelated keys.

---

# **9. `rbind(el, key, source)`**

The “r-bind” binder: binds text, props, attrs, class, style, dataset, aria — using a consistent cleanup model.

### **Signature**

```js
rbind(el, key, source)
```

### **Parameters**

| Param    | Type                 | Required | Meaning                                |
| -------- | -------------------- | -------- | -------------------------------------- |
| `el`     | `Element`            | yes      | Target element                         |
| `key`    | `string`             | yes      | What to bind (see key reference below) |
| `source` | `any \| (() => any)` | yes      | Value or getter function               |

Internally, `source` is normalized to a getter:

* if `typeof source === "function"` → it is used directly as `get`
* else → `get = () => source` 

### **Return value**

* `void`

### **Cleanup model**

No disposer is returned. Cleanup happens via:

```js
disposeOnBind(el)
```

### **Scheduling behavior**

All DOM writes are scheduled through the module’s internal non-blocking queue. 

---

## **9.1 Key reference table (built-in behavior)**

| Key                               | Writes to                          | Removal semantics                          | Notes                                                                 |
| --------------------------------- | ---------------------------------- | ------------------------------------------ | --------------------------------------------------------------------- |
| `""` / `"text"` / `"textContent"` | `el.textContent`                   | `null/undefined → ""`                      | Text is always stringified                                            |
| `"value"`                         | `el.value`                         | `null/undefined → ""`                      | Preserves selection if input is focused                               |
| `"checked"`                       | `el.checked` + attribute           | `truthy → set attr`, `falsy → remove attr` | Boolean + attribute sync                                              |
| `"disabled"`                      | `el.disabled` + attribute          | `truthy → set attr`, `falsy → remove attr` | Boolean + attribute sync                                              |
| `"class"`                         | `el.classList` diff                | —                                          | Accepts string/array/Set/map-object                                   |
| `"style"`                         | `el.style`                         | `null → remove prior style props`          | Accepts cssText string or object map                                  |
| `"dataset.foo"`                   | `el.dataset.foo`                   | `null → delete dataset key`                | `foo` can be any dataset key                                          |
| `"aria-*"`                        | `el.setAttribute("aria-*")`        | `null → removeAttribute(key)`              | Key is used literally                                                 |
| `"attr:name"`                     | `el.setAttribute(name)`            | `null → removeAttribute(name)`             | Forces attribute path                                                 |
| `"prop:name"`                     | `el[name] = value`                 | —                                          | Forces property path (value-like rules for `value/checked/disabled`)  |
| any other string                  | property if exists, else attribute | `null → removeAttribute` if attribute path | Prefers property when `name in el`                                    |

> Warning
> `rbind(...)` does **not** “dedupe” by key. Calling `rbind(el, "textContent", ...)` twice creates **two effects** writing to the same field. Avoid double-binding the same key unless you intentionally want multiple writers. 

---

## **9.2 Examples**

### Example A — Text binding

```js
import { signal, effect } from "./effect-shim.js";
import { rbind } from "./directives-on-bind.js";

globalThis.rxEffect = effect;

const name = signal("RawNode");
rbind(document.querySelector("#title"), "textContent", () => name());
```

### Example B — Input value binding (selection-safe)

```js
import { signal, effect } from "./effect-shim.js";
import { rbind } from "./directives-on-bind.js";

globalThis.rxEffect = effect;

const q = signal("hello");

// If the user is actively typing, selection is preserved when the signal updates.
rbind(document.querySelector("#search"), "value", () => q());
```

### Example C — Class binding with object map

```js
import { signal, effect } from "./effect-shim.js";
import { rbind } from "./directives-on-bind.js";

globalThis.rxEffect = effect;

const active = signal(true);

rbind(document.querySelector("#card"), "class", () => ({
  active: active(),
  disabled: !active(),
}));
```

### Example D — Style object binding + cleanup behavior

```js
import { signal, effect } from "./effect-shim.js";
import { rbind, disposeOnBind } from "./directives-on-bind.js";

globalThis.rxEffect = effect;

const bg = signal("tomato");
const box = document.querySelector("#box");

rbind(box, "style", () => ({
  background: bg(),
  padding: "8px",
}));

// Later:
disposeOnBind(box);
```

### Example E — Dataset and aria bindings

```js
import { signal, effect } from "./effect-shim.js";
import { rbind } from "./directives-on-bind.js";

globalThis.rxEffect = effect;

const uid = signal(42);
const expanded = signal(false);

const el = document.querySelector("#row");

rbind(el, "dataset.userId", () => uid());
rbind(el, "aria-expanded", () => (expanded() ? "true" : "false"));
```

---

# **10. `compileOnBind(root, ctx)` (Legacy Back-Compat)**

A minimal scanner that wires only:

* `r-on` and `r-on:*`
* `r-bind` and `r-bind:*`

This exists to support older import sites that haven’t migrated to a full directive compiler. 

### **Signature**

```js
compileOnBind(root, ctx) -> () => void
```

### **Parameters**

| Param  | Type                          | Required | Meaning                               |
| ------ | ----------------------------- | -------- | ------------------------------------- |
| `root` | `Element \| DocumentFragment` | yes      | Subtree root to scan                  |
| `ctx`  | `object`                      | no       | Lookup table used by attribute values |

### **Behavior**

* If `root` is not nodeType `1` (Element) or `11` (DocumentFragment), returns a noop unbinder. 
* Scans:

  * `root` itself (if it’s an Element)
  * and all descendants via `querySelectorAll('*')` (if available)
* For each element:

  * skips if `el._rnr_onbind_bound` is already truthy
  * binds and removes recognized attributes
  * if anything was bound:

    * sets `el._rnr_onbind_bound = true`
    * stores a disposer that calls `disposeOnBind(el)` 

### **Supported attributes**

#### `r-on="ctxKey"`

* `const ref = ctx[val]`
* If `ref` is an object:

  * binds each property as an event: `{ click: fn, input: fn }`
* Else if `ref` is a function:

  * binds it as `click` handler by default 

#### `r-on:click="ctxKey"`

* Binds event type from attribute name (`click`)
* Uses `ctx[val]` as handler (may be null/undefined) 

#### `r-bind="ctxKey"`

* Equivalent to: `rbind(el, "textContent", ctx[val])` 

#### `r-bind:value="ctxKey"`

* Equivalent to: `rbind(el, "value", ctx[val])` (or any key after `r-bind:`) 

### **Return value**

Returns an `unbind()` function that:

* calls each stored disposer
* swallows disposer errors 

### **Important limitations (code-truth)**

> Warning
> `compileOnBind` does **not** evaluate expressions. Attribute values are treated as **plain keys** into `ctx`.
> Example: `r-bind="user.name"` will look for `ctx["user.name"]`, not `ctx.user.name`. 

> Warning
> `compileOnBind` sets `el._rnr_onbind_bound = true` and never unsets it. Running `compileOnBind(...)` again on the same subtree will skip already-bound elements. 

---

## **10.1 Examples**

### Example A — Wire a fragment from SSR

```html
<div id="app">
  <button r-on:click="inc">+</button>
  <span r-bind="countText"></span>
</div>

<script type="module">
  import { signal, effect } from "./effect-shim.js";
  import { compileOnBind } from "./directives-on-bind.js";

  globalThis.rxEffect = effect;

  const count = signal(0);

  const ctx = {
    inc() { count.set(c => c + 1); },
    countText: () => String(count()),
  };

  const unbind = compileOnBind(document.getElementById("app"), ctx);

  // later, on teardown:
  // unbind();
</script>
```

### Example B — `r-on` object map (multiple events)

```html
<div id="box" r-on="handlers"></div>

<script type="module">
  import { effect } from "./effect-shim.js";
  import { compileOnBind } from "./directives-on-bind.js";

  globalThis.rxEffect = effect;

  const ctx = {
    handlers: {
      mouseenter() { console.log("enter"); },
      mouseleave() { console.log("leave"); },
      click() { console.log("click"); },
    },
  };

  compileOnBind(document.getElementById("box"), ctx);
</script>
```

---

# **11. Chapter Summary**

In this chapter you now have the **complete, source-accurate API contract** for `directives-on-bind.js`:

* `ron(...)` is the event binding powerhouse (delegation + modifiers + reactive toggles)
* `rbind(...)` is the DOM binding engine (keys + binder plugins)
* `disposeOnBind(...)` is the universal teardown mechanism
* `setNonBlockingMode(...)` and `setEventDelegationRoot(...)` are important global knobs
* `compileOnBind(...)` exists for older code paths and should be treated as legacy

---

Reply: **“Begin Chapter 6”** to continue.

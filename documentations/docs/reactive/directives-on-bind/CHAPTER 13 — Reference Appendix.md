# **RawNode Reactive — resources/assets/js/reactive/libs/directives-on-bind.js Documentation**

## **CHAPTER 13 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Appendix Is**

This appendix is a **compact, production-oriented reference** for `directives-on-bind.js`—meant for “I know what it does, I just need the exact shapes / defaults / terms / internals.”

It contains:

* A **glossary** of module-specific terms
* A **modifier & binder reference**
* **State shape snapshots** of internal registries (for mental model + debugging)
* **Lifecycle & teardown** checkpoints
* External integration points (what this module expects from the environment)

All facts here are grounded in the module source. 

---

# **2. Glossary**

### **Binder**

A function registered via `registerBinder(matcher, binderFn)` that takes responsibility for a particular `rbind(...)` key and performs the binding (usually via an effect + DOM writes). 

### **Binding key**

The string you pass as `key` to `rbind(el, key, source)`. Examples:

* `"textContent"`, `"class"`, `"style"`, `"value"`
* `"dataset.foo"`
* `"aria-expanded"`
* `"attr:href"`, `"prop:value"` 

### **Disposer**

A cleanup function registered per element and executed when `disposeOnBind(el)` is called. Disposers include:

* effect disposers
* event listener removers
* delegated target removers
* debounce timer cleanup functions 

### **Delegation**

Event wiring strategy where a single listener is installed on a root (`document` by default), and events are dispatched to registered target elements by walking the event path. This is the default for `ron(...)`. 

### **Delegation root**

The DOM node that receives the delegated event listener (default: `document`, configurable via `setEventDelegationRoot(root)` or per binding via `delegateRoot`). 

### **Modifier**

A wrapper that transforms an event handler (stop propagation, prevent default, key filtering, etc.). Built-ins are registered in the internal modifier registry, and additional wrappers can be registered with `registerEventModifier`. 

### **Non-blocking queue**

An internal micro-queue that batches DOM writes and attach/detach operations. Default scheduling is microtasks, with optional RAF / idle modes. 

---

# **3. Quick Export Cheat Sheet**

| Export                              | Type     | Purpose                                                                                       |
| ----------------------------------- | -------- | --------------------------------------------------------------------------------------------- |
| `setNonBlockingMode(mode)`          | function | Choose `"microtask"` / `"raf"` / `"idle"` scheduling for internal bind queue.                 |
| `disposeOnBind(el)`                 | function | Run and clear all per-node disposers stored for `el`.                                         |
| `setEventDelegationRoot(root)`      | function | Set default root for delegated event listening (`document` by default).                       |
| `registerEventModifier(name, wrap)` | function | Register/override an event modifier wrapper in the internal registry.                         |
| `ron(el, type, handlerOrSpec)`      | function | Bind event handler with modifiers + delegation + reactive swapping + reactive enable/disable. |
| `registerBinder(matcher, binderFn)` | function | Register a custom binder for `rbind` keys (last registered wins).                             |
| `rbind(el, key, source)`            | function | Bind DOM prop/attr/text/class/style/dataset/aria.                                             |
| `compileOnBind(root, ctx)`          | function | Legacy scanner for `r-on*` / `r-bind*` directives in a subtree; returns `unbind()`.           |

Confirmed exports and their roles are directly visible in the file. 

---

# **4. Event Reference Appendix**

## **4.1 `ron(...)` handler spec shape**

`ron(el, type, handlerOrSpec)` accepts either:

1. a function (or a signal-like value treated as handler), or
2. an object spec (the “full power” path). 

### **Spec fields (confirmed by code)**

| Field                             | Type                  |      Default | Meaning                                                                                           |
| --------------------------------- | --------------------- | -----------: | ------------------------------------------------------------------------------------------------- |
| `handler`                         | `function \| any`     |            — | The handler function (or a signal returning one). If not a function at runtime, nothing attaches. |
| `when`                            | `any`                 |       `true` | Enable/disable flag. If provided and falsy, handler is detached / not attached.                   |
| `once`                            | `boolean`             |      `false` | Fire once. Delegated `.once` removes the target from the per-type target set after first run.     |
| `passive`                         | `boolean`             |     inferred | Direct/outside listeners respect this; delegated root listener uses built-in passive defaults.    |
| `capture`                         | `boolean`             |      `false` | Uses capture listener path (supported in delegation and direct).                                  |
| `stop`                            | `boolean`             |      `false` | Calls `event.stopPropagation()` before handler.                                                   |
| `prevent`                         | `boolean`             |      `false` | Calls `event.preventDefault()` before handler.                                                    |
| `self`                            | `boolean`             |      `false` | Only fire if `event.target === el`.                                                               |
| `outside`                         | `boolean`             |      `false` | Fire only if event target is outside `el` (uses root listener, not delegation).                   |
| `key`                             | `string`              |  `undefined` | Only fire if `event.key === key` (when provided).                                                 |
| `code`                            | `string`              |  `undefined` | Only fire if `event.code === code` (when provided).                                               |
| `button`                          | `0\|1\|2`             |  `undefined` | Only fire if `event.button === button` (when provided).                                           |
| `meta` / `alt` / `shift` / `ctrl` | `boolean`             |      `false` | Key modifier checks against `event.metaKey/altKey/shiftKey/ctrlKey`.                              |
| `throttleMs`                      | `number`              |          `0` | Throttle handler (ms).                                                                            |
| `debounceMs`                      | `number`              |          `0` | Debounce handler (ms).                                                                            |
| `delegate`                        | `boolean`             |       `true` | Default is delegated listener unless explicitly `false`.                                          |
| `delegateRoot`                    | `Element \| Document` | default root | Root used for delegation/outside mode.                                                            |

All of these fields are read and normalized inside `ron`. 

---

## **4.2 Built-in modifier names**

Built-in modifiers present in the internal modifier registry include:

* `"stop"`
* `"prevent"`
* `"self"`
* `"outside"`
* `"key"`
* `"code"`
* `"button"`
* `"meta"`, `"alt"`, `"shift"`, `"ctrl"` 

> Note
> The module **also supports plugin modifiers** via `registerEventModifier(name, wrap)`, but whether you can enable a brand-new modifier via `spec[name] = true` is constrained by which fields are propagated into the internal `opt` object during normalization. 

---

## **4.3 Default passive event types**

The module treats these as passive by default:

* `touchstart`
* `touchmove`
* `wheel`
* `pointermove` 

> Warning
> Passive listeners cannot cancel default scrolling/gesture behavior. If you need reliable `preventDefault()` on these, prefer `delegate:false` and set `passive:false`.

---

## **4.4 Delegation dispatch algorithm (mental snapshot)**

Delegated listeners:

* compute an event path (`event.composedPath()` if available; else parent-chain)
* walk the path from target upward
* if a node is in the per-type `targets` set, and has a registered handler for `e.type`, invoke it
* stop if `e.cancelBubble` becomes true (propagation stopped) 

---

# **5. Binding Reference Appendix**

## **5.1 Built-in binders and what they accept**

### `key === "class"`

Accepted value shapes:

* `string` (`"a b c"`)
* `Array`
* `Set`
* `{ [className]: boolean }` map
  Updates are diffed against the previous set (add/remove specific classes). 

### `key === "style"`

Accepted value shapes:

* `null` / `undefined` → remove previously tracked properties
* `string` → set `el.style.cssText`
* object map → `style.setProperty(k, String(v))` / `removeProperty(k)` with diffing 

### `key` matches `dataset.*`

Example: `dataset.userId`
Writes to `el.dataset[userId]` (stringified) or deletes the key when value is nullish. 

### `key` matches `aria-*`

Example: `aria-expanded`
Writes/removes attributes. Nullish removes. 

---

## **5.2 Built-in “value-like” keys**

Special handling exists for:

* `"value"` (preserves cursor selection when active; updates property)
* `"checked"` (sets both property and attribute presence)
* `"disabled"` (sets both property and attribute presence) 

---

## **5.3 Explicit attribute / property prefixes**

### `attr:name`

* nullish → remove attribute
* otherwise → set attribute to `String(v)` 

### `prop:name`

* always uses property assignment (value-like path) 

---

## **5.4 Default key resolution rule**

If the key isn’t handled by:

* a custom binder
* text shorthands
* value-like special cases
* `attr:` / `prop:`

Then the module chooses:

* **property** if `name in el`
* else **attribute** (set/remove) 

---

## **5.5 Binder matching precedence**

* `registerBinder(...)` pushes into an internal array.
* When resolving a key, the binder list is searched from the end: **last registered wins**. 

This is intentional—it allows override layers.

---

# **6. Internal State Snapshots**

This section shows **conceptual shapes** of the internal registries. These are **not exported**, but understanding them is useful for reasoning about behavior and cleanup.

## **6.1 Non-blocking scheduling state**

```txt
NB_MODE: "microtask" | "raf" | "idle"
QUEUE: Array<() => void>
flushQueue(deadline?): runs until budget is exceeded
scheduleTick(): chooses qMicro / raf+micro / idle
```

Key property: queued functions are executed inside `try { fn() } catch {}` (errors swallowed). 

---

## **6.2 Disposal registry**

```ts
DISPOSERS: WeakMap<Element, Array<() => void>>
```

* `pushDispose(el, fn)` pushes cleanups for that element.
* `disposeOnBind(el)` runs all cleanups and deletes the entry. 

---

## **6.3 Event registries**

### Per element, per event type

```ts
EVENT_REG: WeakMap<Element, Map<string, {
  wrapped: (e: Event) => void,
  timers: Array<() => void>
}>>
```

* Used to store the current effective handler for a given element + event type.
* Also stores timer cleanup functions used by debounced handlers. 

### Per (type + capture) delegated root listener

```ts
PER_TYPE: Map<string /* `${cap}|${type}` */, {
  root: Document | Element,
  listener: (e: Event) => void,
  targets: Set<Element>
}>
```

* `targets` are the elements participating in delegation for this `(type,capture,root)` tuple.
* When a target is removed/unmounted, disposal removes it from `targets`. 

---

## **6.4 Modifier and binder registries**

```ts
MODS: Map<string, (handler, options, el) => newHandler>
BINDERS: Array<{ m: string | RegExp | (key)=>boolean, fn: binderFn }>
```

Both are append-only in normal usage (you can override by re-registering the same modifier name or by registering a later binder). 

---

# **7. Lifecycle Hooks & Events**

## **7.1 “Events emitted”**

This module does **not** emit custom events. There is no `dispatchEvent`, no pub/sub, and no logging hooks exported. 

## **7.2 Lifecycle hooks**

There are no explicit lifecycle hooks exported (e.g., no `onMount`/`onUnmount`).

However, there *is* a consistent internal lifecycle per node:

### **Event binding lifecycle (ron)**

1. `ron(...)` stores a per-element record map.
2. An `rxEffect` watches `spec.handler` and `spec.when`.
3. When the effect runs, it schedules `attach(handler, enabled)` via `scheduleBind(...)`.
4. `attach(...)` installs:

   * delegated target membership **or**
   * direct listener **or**
   * outside listener
5. Cleanups are registered in the per-node disposer registry.
6. On teardown, `disposeOnBind(el)` runs all cleanups. 

### **Binding lifecycle (rbind)**

1. `rbind(...)` chooses a binder strategy.
2. It creates an `rxEffect` that reads the current value.
3. The effect schedules the DOM write via `scheduleBind(...)`.
4. The effect disposer is registered for `disposeOnBind(el)` teardown. 

---

# **8. Legacy Compatibility Notes**

## **8.1 `compileOnBind(root, ctx)` contract snapshot**

* Scans `root` and descendants.
* Binds:

  * `r-on` / `r-on:*`
  * `r-bind` / `r-bind:*`
* Uses attribute values as keys into `ctx` (not expressions).
* Removes those directive attributes.
* Marks nodes with `_rnr_onbind_bound = true`.
* Returns `unbind()` that disposes bound nodes. 

> Warning
> Because it is a scanner and wires based on `ctx`, only run it on trusted markup/subtrees (never on user-generated HTML).

## **8.2 External references**

The source comments mention “Modern code should use `compileAll()`” (not present here). Treat it as an external integration point from the wider directive compiler system. 

---

# **9. External Integration Points (What This Module Assumes Exists)**

This module references (but does not define/import):

* `rxEffect` — effect runner used to reactively re-attach handlers and re-apply bindings
* `isSignal` — predicate used to treat values as signals (only used when present)

If these aren’t present in your runtime scope, binding will fail at runtime. 

---

# **10. Final Notes**

This module is intentionally “small but sharp”:

* It provides a **reliable binding contract** (`ron`, `rbind`, `disposeOnBind`)
* It supports **legacy compilation** (`compileOnBind`)
* It centralizes “hard stuff” (delegation, scheduling, cleanup) behind predictable primitives

If you want, we can add an **addendum chapter** with ready-to-paste TypeScript typings for the public API (still code-truthful, not a new API surface).

---

Reply: **“Begin Chapter 14”** to continue.

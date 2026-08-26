# **RawNode Reactive — domx.js Documentation**

## **CHAPTER 5 — API Reference (Module Exports & Global Facilities)**

*(Production-Grade, Enterprise-Level Documentation)*

---

> Note: This chapter documents the **module-level public exports** and global facilities exposed by `resources/assets/js/reactive/libs/domx.js`. 
> The **chainable `DomX` instance methods** (selection/traversal/content/events/reactive bindings/etc.) are documented in **Chapter 6** to keep this API reference readable and truly exhaustive.

### Chapter contents

* **#1** Export surface overview (what you can import)
* **#2** `$()` selector API (default export)
* **#3** `DomX` class (constructor + core guarantees)
* **#4** Global event bus (`on/off/emit`) and phase events
* **#5** Plugin system (`use()`) + supported hook names
* **#6** Scheduler policy (`configureDomxScheduler`)
* **#7** Auto-dispose (`configureDomxAutoDispose`) and cleanup guarantees
* **#8** Measure/Mutate pipeline (`measure/mutate/flushDomxPipeline`)
* **#9** Directive lifecycle bridge (`directivePhase`)
* **#10** `domx` namespace (what lives on it, what plugins may extend)
* **#11** Global publishing bridge (`__DX__` / `__DOMX__`)
* **#12** End-to-end example (imports, plugins, pipeline, auto-dispose)

---

# **1. Export Surface Overview**

`domx.js` is an **ES module** that exports both a **default selector function** and multiple **named utilities**: scheduling configuration, a tiny event bus, plugin installation, pipeline scheduling, and directive lifecycle bridging. 

### ✅ Confirmed exports

| Export                     | Type           | Purpose                                                               | Stable?     |
| -------------------------- | -------------- | --------------------------------------------------------------------- | ----------- |
| `default` (`$`)            | function       | Select elements / run DOM-ready callback; returns a `DomX` collection | ✅ Confirmed |
| `$`                        | function       | Named export alias of the default selector                            | ✅ Confirmed |
| `DomX`                     | class          | Element-only chainable collection wrapper                             | ✅ Confirmed |
| `domx`                     | object         | Public namespace (policy + helpers + plugin extension point)          | ✅ Confirmed |
| `configureDomxScheduler`   | function       | Configure cooperative scheduling policy shared with helpers           | ✅ Confirmed |
| `configureDomxAutoDispose` | function       | Enable/disable MutationObserver-driven cleanup for removed nodes      | ✅ Confirmed |
| `configureDomxPipeline`    | function       | Configure measure/mutate pipeline scheduler                           | ✅ Confirmed |
| `measure`                  | function       | Queue DOM “reads” to run before writes (Promise-based)                | ✅ Confirmed |
| `mutate`                   | function       | Queue DOM “writes” to run after reads (Promise-based)                 | ✅ Confirmed |
| `flushDomxPipeline`        | async function | Manually flush queued measure/mutate work                             | ✅ Confirmed |
| `on`                       | function       | Subscribe to DomX bus events (phases, insert, plugin lifecycle, etc.) | ✅ Confirmed |
| `off`                      | function       | Unsubscribe from DomX bus events                                      | ✅ Confirmed |
| `emit`                     | function       | Emit an event on the DomX bus                                         | ✅ Confirmed |
| `use`                      | function       | Install/uninstall a plugin + optional hook methods                    | ✅ Confirmed |
| `directivePhase`           | function       | Emit `directive:*` lifecycle events (bridge for directives/devtools)  | ✅ Confirmed |

> Tip: The `domx` namespace also exposes convenient aliases like `domx.measure`, `domx.mutate`, `domx.configureAutoDispose`, etc. (see **§10**). 

---

# **2. `$()` — Selector / Wrapper API (Default Export)**

## Signature

```js
$(sel, root?)
```

### Parameters

* `sel` *(many types)*:

  * `string` — CSS selector
  * `Element` — a single element
  * `NodeList` / `Array` — collection of nodes (elements are kept, non-elements are dropped)
  * `DomX` instance — re-wraps the same internal array (copy)
  * `function` — treated as **DOM-ready callback** (`$(fn)`), returns an empty collection
* `root` *(optional)*:

  * `Element` — scope for `querySelectorAll`
  * `DomX` instance — accepted; will be unwrapped to `root.el`

### Return value

* A new `DomX` instance containing **unique Elements only**.

## Runtime & safety guarantees

* ✅ **Never throws** for invalid selectors/inputs — it will simply return an empty collection in many cases (or fail safely if `root` cannot query).
* ✅ **SSR-safe selection behavior**: if `document` is not available, `$()` returns an empty collection.
* ✅ **Element-only wrapper**: even if you pass a `Text` node, it will be filtered out (because `DomX` only keeps `nodeType === 1`). 

## Examples

### Example 1 — Standard selection

```js
import $ from "./domx.js";

$(".card").addClass("active");
```

### Example 2 — Scoped selection

```js
import $ from "./domx.js";

const root = $("#app").el;
$(".btn", root).attr("data-scope", "app");
```

### Example 3 — DOM ready callback

```js
import $ from "./domx.js";

$(() => {
  // Runs on DOMContentLoaded (or immediately if DOM already loaded)
  $("#status").text("Ready!");
});
```

> Note: `$(fn)` **does not** return matching nodes. It returns an empty `DomX` collection (by design). 

---

# **3. `DomX` — Collection Class (Constructor + Core Guarantees)**

## Signature

```js
new DomX(nodes)
```

### Parameters

* `nodes: Element[]`
  In practice, you rarely call the constructor directly—`$()` does it for you.

### Core invariants (important for correctness)

* ✅ **Elements only**: `DomX` filters to `nodeType === 1` (Element).
* ✅ **Uniqued**: duplicates are removed by identity (uses a `Set`).
* ✅ **Order-preserving**: elements are kept in the order encountered.

### Key properties (documented in full in Chapter 6)

* `domxInstance.length` — number of elements
* `domxInstance.el` — first element or `null` (also defined as a back-compat getter)

> Integration note: Reactive bindings in `DomX` use `effect()` from `effect-shim.js`.  

---

# **4. Global Bus — `on()`, `off()`, `emit()` and Phase Events

DomX includes an ultra-tiny event bus meant for:

* plugins (transitions, instrumentation, devtools),
* runtime introspection,
* performance profiling hooks.

It is intentionally **never-throw**: handlers are called in `try/catch`, and errors are swallowed. 

---

## 4.1 `on(event, handler)`

### Signature

```js
const unsubscribe = on(event, handler);
```

### Parameters

| Parameter | Type                    | Required | Meaning                     |
| --------- | ----------------------- | -------- | --------------------------- |
| `event`   | `string` (coerced)      | ✅        | Event name                  |
| `handler` | `(payload:any) => void` | ✅        | Called with emitted payload |

### Returns

* `() => void` — an unsubscribe function.

### Behavior

* If `event` is falsy or `handler` is not a function, `on()` returns a **no-op** unsubscribe.

### Example — Subscribe to mutation phase

```js
import { on } from "./domx.js";

const off = on("mutate:start", (ctx) => {
  console.log("mutate started:", ctx);
});

// later
off();
```

---

## 4.2 `off(event, handler)`

### Signature

```js
off(event, handler);
```

### Behavior

* Removes `handler` from the event’s subscriber set.
* If the set becomes empty, the event key is removed from the bus map.

> Note: `off()` is **best-effort** and wrapped in `try/catch`. 

---

## 4.3 `emit(event, payload)`

### Signature

```js
const count = emit(event, payload);
```

### Returns

* `number` — how many handlers were invoked (even if some throw).

### Behavior

* If no listeners exist, returns `0`.

### Example — Emit a custom devtools event

```js
import { emit } from "./domx.js";

emit("devtools:ping", { at: Date.now() });
```

---

## 4.4 Built-in event naming patterns (✅ Confirmed)

DomX emits events in a few consistent patterns:

### A) Phase events: `<phase>:start` and `<phase>:end`

Internally, many operations run inside `phase(name, ctx, fn)`, which conditionally emits:

* `${name}:start`
* `${name}:end`

Common phase names you can observe:

* `mutate:*` — most DOM write methods
* `remove:*` — `.remove()`
* `htmlUnsafe:*` — `.html(v, { unsafe:true })`
* `pipeline:measure:*`, `pipeline:mutate:*` — pipeline batches

Payload is typically a small context object like:

```js
{ op: "text", count: 3 }
```

(Shape varies by operation.) 

### B) Insert events: `insert:start` and `insert:end`

DomX emits insert phases for certain insert operations:

* `append`, `prepend`, `before`, `after`, `replaceWith`, `appendTo`, `prependTo`

Payload shape (per inserted element node):

```js
{ el: Element, parent: Node|null, op: "append" | "prepend" | ... }
```

> Warning: Insert events are emitted **only** for nodes where `nodeType === 1`.
> If you append a `DocumentFragment` (e.g. unsafe HTML string or array input), the fragment itself is **not** an element, so insert events may not fire for the fragment’s children. 

### C) Plugin lifecycle events

* `plugin:install` — emitted when `use(plugin)` installs
* `plugin:uninstall` — emitted when uninstalled

Payload:

```js
{ plugin }
```

### D) Auto-dispose event

* `dispose:auto` — emitted for elements auto-cleaned by MutationObserver (if listeners exist)

Payload:

```js
{ el: Element }
```

---

# **5. `use(plugin)` — Plugin System + Hook Names**

The plugin system has two layers:

1. **Installer/uninstaller** (`plugin.install(domx)`, `plugin.uninstall(domx)`)
2. **Hook methods** invoked during DOM operations (legacy “hook bus” pattern)

Everything is **best-effort**: errors are swallowed to prevent plugins from breaking the app. 

---

## 5.1 `use(plugin)`

### Signature

```js
const uninstall = use(plugin);
```

### Parameters

| Parameter | Type     | Required | Meaning                                          |
| --------- | -------- | -------- | ------------------------------------------------ |
| `plugin`  | `object` | ✅        | Plugin object (identity is used for idempotency) |

### Returns

* `() => void` — uninstall function.

### Install/uninstall lifecycle (✅ Confirmed)

* If `plugin.install(domx)` exists:

  * called once during `use(plugin)`
  * if it returns a function, that function is stored as an additional uninstall step
* When uninstaller runs:

  * calls `plugin.uninstall(domx)` if present
  * calls the function returned by `install()` if present
  * emits `plugin:uninstall`

### Idempotency behavior (important edge case)

If you call `use(plugin)` twice with the **same object identity**:

* The second call returns an uninstaller that **only removes the plugin from the internal set**.
* It does **not** re-run `install()`.

This is exactly what the code does (object-identity based). 

---

## 5.2 Plugin hook methods (✅ Confirmed hook names)

DomX calls `plug(name, ...args)` in specific places. If a plugin defines a method with a matching name, it will be invoked:

| Hook name        | When it fires                                          | Arguments                     |
| ---------------- | ------------------------------------------------------ | ----------------------------- |
| `beforeHtml`     | before unsafe `.html()` writes innerHTML               | `(el, htmlValue)`             |
| `afterHtml`      | after unsafe `.html()` writes innerHTML                | `(el)`                        |
| `onUpdate`       | after many DOM updates (text/html/bindings/empty/etc.) | `(el)`                        |
| `onEventBind`    | after `.on()` binds a DOM event                        | `(el, eventName)`             |
| `onDelegateBind` | after `.delegate()` wires delegated binding            | `(root, selector, eventType)` |

> Note: Hook methods are not emitted on the global event bus—they’re direct method calls on each installed plugin. 

### Example — Minimal plugin that logs updates

```js
import $ , { use } from "./domx.js";

const loggerPlugin = {
  install(domx) {
    console.log("DomX plugin installed", domx);
  },
  onUpdate(el) {
    console.log("[DomX update]", el);
  },
  uninstall() {
    console.log("DomX plugin uninstalled");
  }
};

const un = use(loggerPlugin);

$("#app").text("Hello");
// console: [DomX update] <div id="app">...

un();
```

---

# **6. `configureDomxScheduler()` — Cooperative Scheduler Policy**

DomX maintains a small shared policy object:

```js
{ mode: "microtask" | "raf" | "idle", sliceMs: number }
```

It is:

* exposed as `domx.policy`,
* used by a few budgeted operations (notably `.batch()` and auto-dispose’s heavy path),
* kept best-effort in sync with `helpers.js` via `setHelpersPolicy()`. 

> Note: DomX also attempts to auto-sync policy from `directives.js` if it can dynamically import it and read `getDirectiveSchedulerPolicy()`. This is a best-effort background sync and never throws.  

---

## 6.1 Signature

```js
configureDomxScheduler({ mode, sliceMs } = {})
```

## 6.2 Options

| Option    | Type                             |                                Default | Meaning                     | Notes                           |     |
| --------- | -------------------------------- | -------------------------------------: | --------------------------- | ------------------------------- | --- |
| `mode`    | `"microtask" \| "raf" \| "idle"` | `"microtask"` (or from helpers policy) | How time-sliced work yields | Invalid values are ignored      |     |
| `sliceMs` | `number`                         |           `7` (or from helpers policy) | Budget per slice in ms      | Must be `> 0`; stored as int (` | 0`) |

## 6.3 Side effects

* Updates internal `POLICY`.
* Best-effort calls `setHelpersPolicy({ mode, sliceMs })` in a try/catch. 

## Examples

### Example 1 — Prefer rAF scheduling with a small slice budget

```js
import { configureDomxScheduler } from "./domx.js";

configureDomxScheduler({ mode: "raf", sliceMs: 5 });
```

### Example 2 — Idle scheduling for background-heavy UI

```js
import { configureDomxScheduler } from "./domx.js";

configureDomxScheduler({ mode: "idle", sliceMs: 10 });
```

---

# **7. `configureDomxAutoDispose()` — Automatic Cleanup on DOM Removal**

DomX tracks per-element cleanup functions internally (event listener removers, reactive effect disposers, etc.). Many DomX methods run these cleanups when they remove/replace content.

But sometimes nodes are removed **outside** DomX (template re-render, external morphing, manual `.removeChild()`), which can cause leaks.

`configureDomxAutoDispose()` enables a `MutationObserver` that watches removals and runs cleanup for removed subtrees. 

---

## 7.1 Signature

```js
const ok = configureDomxAutoDispose({ enabled, root, subtree } = {})
```

## 7.2 Options

| Option    | Type      |                    Default | Meaning                 | Notes                                      |
| --------- | --------- | -------------------------: | ----------------------- | ------------------------------------------ |
| `enabled` | `boolean` |                    `false` | Enable/disable observer | `enabled:false` actively disables + resets |
| `root`    | `Element` | `document.documentElement` | Observer root element   | Ignored if not an element                  |
| `subtree` | `boolean` |                     `true` | Observe entire subtree  | Useful to limit scope                      |

## 7.3 Return value

* `true` if the request was applied (or disabled) successfully.
* `false` if unavailable or not enabled.

### When it returns `false` (✅ Confirmed)

* No `document` available (SSR), or
* `MutationObserver` is not available, or
* You didn’t pass `enabled:true` and it was not already enabled. 

---

## 7.4 Cleanup semantics (✅ Confirmed)

When nodes are removed, DomX will:

* enqueue removed `Element` or `DocumentFragment` nodes,
* flush in a microtask,
* skip elements that are still connected (handles “move” operations safely),
* run cleanups for:

  * the element,
  * all descendant elements,
* optionally emit `dispose:auto` for each disposed element (only if listeners exist).

For large batches (≥ 64 removed nodes), DomX uses `timeSlice()` with the current helpers/domx policy to avoid long tasks. 

---

## Examples

### Example 1 — Enable auto-dispose globally

```js
import { configureDomxAutoDispose } from "./domx.js";

// Enable for the full document (default root is documentElement)
configureDomxAutoDispose({ enabled: true });
```

### Example 2 — Enable only inside `#app` and disable subtree scanning

```js
import { configureDomxAutoDispose } from "./domx.js";
import $ from "./domx.js";

configureDomxAutoDispose({
  enabled: true,
  root: $("#app").el,
  subtree: true, // keep true unless you have a strong reason
});
```

### Example 3 — Observe auto-dispose via the bus

```js
import { on, configureDomxAutoDispose } from "./domx.js";

on("dispose:auto", ({ el }) => {
  console.log("Auto-disposed:", el);
});

configureDomxAutoDispose({ enabled: true });
```

> Tip: Auto-dispose is most valuable when you have reactive bindings or observers attached to nodes that may be removed by code you don’t control (morphers, template diffing, third-party widgets). 

---

# **8. Measure/Mutate Pipeline — `measure()`, `mutate()`, `flushDomxPipeline()`**

This module includes a FastDOM-like pipeline:

* `measure(fn)` queues DOM reads
* `mutate(fn)` queues DOM writes
* flush runs **all reads first**, then **all writes**, reducing layout thrash. 

---

## 8.1 `configureDomxPipeline({ mode, sliceMs })`

### Signature

```js
configureDomxPipeline({ mode, sliceMs } = {})
```

### Options

| Option    | Type                             |                                 Default | Meaning                       | Notes                  |     |
| --------- | -------------------------------- | --------------------------------------: | ----------------------------- | ---------------------- | --- |
| `mode`    | `"microtask" \| "raf" \| "idle"` | `"raf"` if available else `"microtask"` | When pipeline flush runs      | Invalid values ignored |     |
| `sliceMs` | `number`                         |                                     `7` | Budget for large task batches | Stored as int (`       | 0`) |

---

## 8.2 `measure(fn)` and `mutate(fn)`

### Signatures

```js
const value = await measure(fn);
const value = await mutate(fn);
```

### Parameters

| Parameter | Type        | Required | Meaning                     |
| --------- | ----------- | -------- | --------------------------- |
| `fn`      | `() => any` | ✅        | Work to run in the pipeline |

### Return value

* Always returns a `Promise`.
* Resolves with whatever `fn()` returned.
* If `fn` is not a function, resolves `undefined` (no-op). 

### Error behavior

* If `fn()` throws, the Promise is rejected with that error.

---

## 8.3 `flushDomxPipeline()`

### Signature

```js
await flushDomxPipeline();
```

### Behavior (✅ Confirmed)

* No-op if already running.
* Copies current queues (so tasks enqueued during flush run in a later tick).
* Runs:

  1. all `measure` tasks
  2. all `mutate` tasks
* If anything remains after flush, schedules another flush. 

---

## 8.4 Pipeline events you can observe

During task runs, DomX emits:

* `pipeline:measure:start` / `pipeline:measure:end`
* `pipeline:mutate:start` / `pipeline:mutate:end`

Payload example:

```js
{ op: "pipeline", label: "measure", count: 12 }
```

---

## Examples

### Example 1 — Classic read → write without layout thrash

```js
import { measure, mutate } from "./domx.js";
import $ from "./domx.js";

const box = $("#box");

const rect = await measure(() => box.el.getBoundingClientRect());
await mutate(() => {
  box.css("transform", `translateX(${Math.round(rect.width)}px)`);
});
```

### Example 2 — Force a flush now (testing / deterministic UI)

```js
import { measure, mutate, flushDomxPipeline } from "./domx.js";

measure(() => document.body.clientWidth);
mutate(() => document.body.classList.add("measured"));

await flushDomxPipeline();
```

---

# **9. `directivePhase(phase, meta)` — Directive Lifecycle Bridge**

DomX exposes a small helper to emit directive lifecycle events:

```js
emit(`directive:${phase}`, meta)
```

This exists so the directive layer (and devtools/plugins) can observe directive mount/update/unmount flows without importing directive internals.  

## Signature

```js
directivePhase(phase, meta)
```

### Parameters

| Parameter | Type     | Required | Meaning                           |
| --------- | -------- | -------- | --------------------------------- |
| `phase`   | `string` | ✅        | Phase name (e.g. `"mount:start"`) |
| `meta`    | `any`    | ✅        | Payload forwarded to listeners    |

### Return value

* `void` (and wrapped in try/catch).

### Example — Observe directive mounts

```js
import { on } from "./domx.js";

on("directive:mount:start", (meta) => {
  console.log("Directive mount started:", meta);
});
```

---

# **10. `domx` Namespace Object**

`domx` is a plain object (`Object.create(null)`) intended as:

* a stable namespace for helpers,
* a plugin extension point,
* a shared policy container. 

## 10.1 Confirmed properties

These properties are assigned by this module:

* `domx.policy` → the live scheduler policy object (`{ mode, sliceMs }`)
* `domx.configureScheduler` → `configureDomxScheduler`
* `domx.on` / `domx.off` / `domx.emit` → bus functions
* `domx.autoDispose` → internal auto-dispose state object
* `domx.configureAutoDispose` → `configureDomxAutoDispose`
* `domx.pipeline` → pipeline policy object
* `domx.configurePipeline` → `configureDomxPipeline`
* `domx.flushPipeline` → `flushDomxPipeline`
* `domx.measure` / `domx.mutate` → pipeline queue helpers
* `domx.directive` → `directivePhase`
* `domx.$` → the selector function
* `domx.DomX` → the class
* `domx.use` → `use(plugin)` 

> Warning: `domx.policy`, `domx.autoDispose`, and `domx.pipeline` are **live mutable objects** (not frozen). Treat them as **read-mostly** unless you intentionally want to mutate global behavior. Prefer calling the `configure*()` functions. 

---

# **11. Global Publishing Bridge — `__DX__` / `__DOMX__`**

At the end of the module, DomX publishes a small bridge on `globalThis` (or `window`):

* `globalThis.__DX__`
* `globalThis.__DOMX__` (alias to `__DX__`)

Purpose:

* Allow build-free plugins to patch `DomX.prototype`
* Provide a single global pointer to the shared `domx` namespace 

## 11.1 Shape (✅ Confirmed)

```js
__DX__ = {
  proto: DomX.prototype | null,
  wait: Array<(proto) => void>,
  domx: domx | null
}
```

## 11.2 Prototype extension queue semantics (important!)

When `domx.js` loads:

* If `__DX__.proto` is not set yet:

  * it sets `__DX__.proto = DomX.prototype`
  * it drains and calls each function from `__DX__.wait`
* If `__DX__.proto` is already set:

  * it does **not** drain `wait` again (idempotent behavior)

### Example — Patch DomX prototype without importing (script-first plugin)

```html
<script>
  // Runs before domx.js loads:
  window.__DX__ = window.__DX__ || { proto: null, wait: [], domx: null };
  window.__DX__.wait.push((proto) => {
    proto.flash = function flash() {
      return this.addClass("flash").mutate(() => {});
    };
  });
</script>

<script type="module">
  import "./domx.js";
  // Now `$(".x").flash()` exists
</script>
```

> Warning: If you push to `__DX__.wait` **after** `domx.js` has already loaded (and `proto` is set), your queued patch will **not** auto-run. In that case, patch `__DX__.proto` directly. 

---

# **12. End-to-End Example — Imports + Plugin + Pipeline + Auto-Dispose**

This example shows how module-level exports fit together in a production-ish setup.

```html
<div id="app">
  <button class="btn">Measure + Mutate</button>
  <div id="box" style="width: 120px; height: 20px; border: 1px solid #ccc;"></div>
</div>

<script type="module">
  import $, {
    domx,
    on,
    use,
    measure,
    mutate,
    configureDomxPipeline,
    configureDomxAutoDispose
  } from "./domx.js";

  // 1) Plugin: simple instrumentation
  use({
    onUpdate(el) {
      // Called after many DomX updates
      console.log("[update]", el.tagName, el.id || "");
    }
  });

  // 2) Observe phase events
  on("pipeline:measure:start", (ctx) => console.log("pipeline measure start", ctx));
  on("pipeline:mutate:end", (ctx) => console.log("pipeline mutate end", ctx));

  // 3) Pipeline policy: use rAF when possible
  configureDomxPipeline({ mode: "raf", sliceMs: 7 });

  // 4) Auto-dispose to avoid leaks on external removals
  configureDomxAutoDispose({ enabled: true });

  // 5) Wire UI
  $(".btn").on("click", async () => {
    const box = $("#box");

    const rect = await measure(() => box.el.getBoundingClientRect());
    await mutate(() => {
      box.text(`width: ${Math.round(rect.width)}px`);
    });
  });
</script>
```

---

# **Summary (Chapter 5)**

In this chapter you now have a complete, code-truth reference for DomX’s **module-level API surface**:

* `$()` selection semantics and DOM-ready shortcut
* Global event bus (`on/off/emit`) and the confirmed event naming patterns
* Plugin installation (`use()`) + the confirmed hook method names
* Cooperative scheduler policy (`configureDomxScheduler`)
* Auto-dispose lifecycle (`configureDomxAutoDispose`) and `dispose:auto`
* Measure/mutate pipeline for layout safety
* Directive lifecycle bridge (`directivePhase`)
* `domx` namespace contract and the global `__DX__/__DOMX__` bridge 

Reply: **“Begin Chapter 6”** to continue.

# **RawNode Reactive — DomX (`resources/assets/js/reactive/libs/domx.js`) Documentation**

## **CHAPTER 13 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

### In this chapter

* A precise **glossary** of DomX terms
* The **DomX global event bus**: naming patterns + payload shapes
* The **plugin contract**: hooks DomX actually calls
* The **global bridge** (`__DX__ / __DOMX__`) reference
* **State shape snapshots** for debugging / devtools
* A **cleanup trigger matrix** (what actually disposes what)

> Note
> Everything in this appendix is grounded in the actual module behavior and conventions in `domx.js`. 

---

# **1. Glossary**

| Term                                 | Meaning in DomX                                                                                     | Where you see it                                             |          |                                                          |
| ------------------------------------ | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | -------- | -------------------------------------------------------- |
| **DomX / `$()`**                     | The selector function returning a **DomX collection** (wrapper around a de-duplicated `Element[]`). | `$(sel, root)` returns `new DomX(toArray(sel, root))`.       |          |                                                          |
| **Collection**                       | A `DomX` instance holding a private array `._` of **unique Elements**.                              | `class DomX { constructor(nodes) { ... this._ = [] ... } }`  |          |                                                          |
| **Wrapper / DomX wrapper**           | The `DomX` object (not a DOM node) that exposes chainable methods.                                  | `unwrapRoot()` recognizes `{ el }` wrappers.                 |          |                                                          |
| **`el`**                             | Convenience getter for the **first element** in the collection (`null` if empty).                   | `get el() { return this._[0]                                 |          | null; }` + back-compat defineProperty.                   |
| **Cleanup**                          | A disposer function stored in a per-element bucket (WeakMap) and executed when disposed.            | `cleanup()`, `dispose()`, auto-dispose pipeline.             |          |                                                          |
| **Tree cleanup**                     | Running cleanups for an element **and all descendants**.                                            | `runTreeCleanups(root)` → descendants + root.                |          |                                                          |
| **Descendant cleanup**               | Running cleanups for **descendants only** (not including root).                                     | `runDescendantCleanups(root)` uses `querySelectorAll("*")`.  |          |                                                          |
| **Auto-dispose**                     | Optional MutationObserver-based cleanup when nodes leave the DOM **outside DomX APIs**.             | `configureDomxAutoDispose()` + `AUTO_DISPOSE` state.         |          |                                                          |
| **Scheduler policy (`domx.policy`)** | Shared `{ mode, sliceMs }` used by DomX batch operations (and synced to helpers policy).            | `POLICY` + `configureDomxScheduler()`.                       |          |                                                          |
| **`mode`**                           | Cooperative yield strategy: `"microtask"                                                            | "raf"                                                        | "idle"`. | Used by `configureDomxScheduler`, `timeSlice`, pipeline. |
| **`sliceMs`**                        | Per-slice time budget (ms) for chunked work.                                                        | Used by `timeSlice` in helpers and DomX.                     |          |                                                          |
| **Pipeline (measure/mutate)**        | FastDOM-like queue: run **reads** (measure) before **writes** (mutate).                             | `MEASURE_Q`, `MUTATE_Q`, `flushDomxPipeline`.                |          |                                                          |
| **Phase events**                     | `"<name>:start"` and `"<name>:end"` emitted around wrapped operations.                              | `phase()` / `phaseAsync()`.                                  |          |                                                          |
| **Directive-phase events**           | `directive:<phase>` event channel for directive lifecycle instrumentation.                          | `directivePhase()` in DomX + emissions in directives module. |          |                                                          |
| **Safe-by-default strings**          | When converting input to nodes, strings become **Text nodes** unless `unsafe: true`.                | `toNode(x, { unsafe })`.                                     |          |                                                          |

---

# **2. DomX Global Event Bus**

DomX includes a global, never-throw, ultra-tiny bus:

* `on(event, handler)` → subscribes and returns an **unsubscribe** function
* `off(event, handler)` → removes the handler
* `emit(event, payload)` → calls all handlers and returns **how many were invoked**

✅ Confirmed behaviors (important for devtools/plugins):

* Event names are stringified via `String(event)`.
* Handlers are stored as a `Set`, so the same function identity won’t be added twice.
* `emit()` **swallows handler errors** and continues.
* `emit()` returns the number of handlers attempted (not “successful” handlers). 

### Bus signatures (confirmed)

```js
on(event: string, handler: (payload:any)=>void): () => void
off(event: string, handler: Function): void
emit(event: string, payload?: any): number
```

These are the foundation for:

* **Phase events** (`mutate:start`, `mutate:end`, etc.)
* **Insert events** (`insert:start`, `insert:end`)
* **Pipeline events** (`pipeline:measure:start`, etc.)
* **Directive lifecycle events** (`directive:mount:start`, etc.)
* **Plugin lifecycle events** (`plugin:install`, `plugin:uninstall`)

---

# **3. Event Name Catalog**

This section lists events that **DomX itself emits**, plus the **directive lifecycle events** that are emitted through DomX by the directives layer.

## **3.1 Event name patterns**

### **A) Phase wrapper pattern**

For any `phase("<name>", ctx, fn)` call, DomX may emit:

* `"<name>:start"`
* `"<name>:end"`

…but only if there are listeners for those names (`hasListeners()` is checked). 

DomX uses this wrapper internally for operations like:

* `"mutate"` (most DOM writes)
* `"remove"` (element removal)
* `"htmlUnsafe"` (explicitly unsafe HTML injection)
* `"pipeline:<label>"` (budgeted pipeline flushes)

### **B) Insert events**

Insert operations can emit:

* `"insert:start"`
* `"insert:end"`

…but only for **Element nodes** (`nodeType === 1`). 

> Warning
> If you append/prepend **a string** (safe-by-default → Text node) or a **DocumentFragment**, insert events will not fire because the emitter only emits for `nodeType === 1`.

---

## **3.2 Built-in events (DomX module)**

| Event                                             | Status      | When it fires                                           | Payload shape                                       |
| ------------------------------------------------- | ----------- | ------------------------------------------------------- | --------------------------------------------------- |
| `plugin:install`                                  | ✅ Confirmed | After `use(plugin)` attempts plugin install             | `{ plugin }`                                        |
| `plugin:uninstall`                                | ✅ Confirmed | When returned disposer runs and uninstalls plugin       | `{ plugin }`                                        |
| `dispose:auto`                                    | ✅ Confirmed | When auto-dispose cleans a disconnected element subtree | `{ el }`                                            |
| `insert:start`                                    | ✅ Confirmed | Immediately before a DOM insert operation               | `{ el, parent, op }` (Element only)                 |
| `insert:end`                                      | ✅ Confirmed | Immediately after a DOM insert operation                | `{ el, parent, op }` (Element only)                 |
| `<phase>:start`                                   | ✅ Confirmed | Before an operation wrapped by `phase/phaseAsync`       | `ctx` object provided by the caller                 |
| `<phase>:end`                                     | ✅ Confirmed | After an operation wrapped by `phase/phaseAsync`        | `ctx` object provided by the caller                 |
| `pipeline:measure:start` / `pipeline:measure:end` | ✅ Confirmed | When flushing queued measure tasks                      | `{ op:"pipeline", label:"measure", count:number }`  |
| `pipeline:mutate:start` / `pipeline:mutate:end`   | ✅ Confirmed | When flushing queued mutate tasks                       | `{ op:"pipeline", label:"mutate", count:number }`   |

### Insert `op` values (confirmed)

DomX sets `payload.op` to the operation name:

* `"append"`, `"prepend"`, `"before"`, `"after"`, `"replaceWith"`, `"appendTo"`, `"prependTo"`

---

## **3.3 Directive lifecycle events (emitted through DomX)**

DomX provides:

```js
domx.directive(phase, meta)
```

which emits:

```js
emit(`directive:${String(phase)}`, meta)
```

✅ Confirmed.

Separately, the directives layer imports `emit` from DomX and emits directive lifecycle events into the same channel:

* It imports `emit as domxEmit` from `./domx.js`
* Then calls `domxEmit(\`directive:${phase}`, payload)` 

### Common directive phases you can reliably expect (from directives module)

| Event                     | Status      | Emitted by       | Typical payload fields                       |
| ------------------------- | ----------- | ---------------- | -------------------------------------------- |
| `directive:mount:start`   | ✅ Confirmed | directives layer | `{ el, name, arg, mods, mod, expr, value? }` |
| `directive:mount:end`     | ✅ Confirmed | directives layer | same meta, sometimes `value`                 |
| `directive:update:start`  | ✅ Confirmed | directives layer | meta + `{ value }`                           |
| `directive:update:end`    | ✅ Confirmed | directives layer | meta + `{ value }`                           |
| `directive:unmount:start` | ✅ Confirmed | directives layer | `{ el, name, arg, mods, mod, expr }`         |
| `directive:unmount:end`   | ✅ Confirmed | directives layer | meta                                         |
| `directive:error`         | ✅ Confirmed | directives layer | meta + `{ phase, error, value? }`            |

> Tip
> This makes DomX’s bus a natural “single pipe” for **devtools**: you can observe DOM operations (`mutate:*`, `insert:*`) and directive lifecycle (`directive:*`) in one place.

---

# **4. Plugin Contract Appendix**

DomX has **two plugin “interfaces”**:

1. **Installer interface**: `install(domx)` / `uninstall(domx)` (formal)
2. **Hook method conventions**: `beforeHtml`, `afterHtml`, `onUpdate`, etc. (convention-based)

## **4.1 Installer interface (formal, confirmed)**

A plugin object may define:

* `install(domx)` → optional; if it returns a function, it becomes an extra uninstaller
* `uninstall(domx)` → optional; called when disposer runs

DomX guarantees:

* Plugins are **idempotent by object identity** (`PLUGS` is a `Set`).
* Plugin install/uninstall errors are swallowed.
* `plugin:install` and `plugin:uninstall` are emitted (best-effort).

### Minimal plugin skeleton

```js
import { use } from "./domx.js";

const uninstall = use({
  install(domx) {
    // setup
    return () => {
      // optional cleanup returned by install()
    };
  },
  uninstall(domx) {
    // teardown
  }
});

// later
uninstall();
```

## **4.2 Hook method conventions (called by DomX)**

DomX uses an internal `plug(name, ...args)` dispatcher that calls `plugin[name](...args)` for each plugin, swallowing errors.

These hook names are **confirmed because DomX calls them**:

| Hook method name | Status      | Called when                                                     | Arguments                |
| ---------------- | ----------- | --------------------------------------------------------------- | ------------------------ |
| `beforeHtml`     | ✅ Confirmed | Before `innerHTML = ...` for unsafe HTML paths                  | `(el, nextHtml)`         |
| `afterHtml`      | ✅ Confirmed | After `innerHTML = ...` for unsafe HTML paths                   | `(el)`                   |
| `onUpdate`       | ✅ Confirmed | After many updates (text/html/binds/empty, etc.)                | `(el)`                   |
| `onEventBind`    | ✅ Confirmed | When `.on(types, handler)` binds DOM events                     | `(el, type)`             |
| `onDelegateBind` | ✅ Confirmed | When `.delegate(selector, type, handler)` binds delegated event | `(root, selector, type)` |

> Note
> These hooks are not “typed” or centrally defined—DomX simply calls methods by name. Treat them as a **soft contract**: they’re real today because the code calls them, but they can evolve.

---

# **5. Global Bridge Reference (`__DX__ / __DOMX__`)**

DomX publishes a tiny global bridge so plugins (or extensions) can:

* extend `DomX.prototype` **even if loaded before DomX**
* access the `domx` namespace from global scope

✅ Confirmed behavior:

* On load, DomX ensures a global `__DX__` object exists:

  * `{ proto: null, wait: [], domx: null }` if missing
* If `__DX__.proto` is missing, it becomes `DomX.prototype`
* Any queued functions in `__DX__.wait` are called with `DomX.prototype`
* It then sets `__DX__.domx = domx`
* It aliases `__DOMX__` to `__DX__` if not already set 

### Typical usage: prototype extension before DomX loads

```html
<script>
  // Safe pre-load queue
  globalThis.__DX__ = globalThis.__DX__ || { proto: null, wait: [], domx: null };
  globalThis.__DX__.wait.push((proto) => {
    proto.flash = function (msg) {
      return this.addClass("flash").text(msg);
    };
  });
</script>

<script type="module">
  import $ from "./domx.js";
  $(".toast").flash("Hello");
</script>
```

> Warning
> Prototype extension is global and permanent for the page lifetime. Keep names **unique**, document your extension methods, and avoid clobbering existing methods. 

---

# **6. State Shape Snapshots**

These snapshots are useful when building devtools, writing tests, or logging internal state.

## **6.1 `domx` namespace snapshot**

DomX exports a namespace object intended for plugins to extend:

```js
import { domx } from "./domx.js";

console.log(domx);
```

Confirmed keys (initial set, plus exposures):

```js
{
  // Scheduling / policy
  policy: { mode: "microtask"|"raf"|"idle", sliceMs: number },
  configureScheduler: Function,

  // Global bus
  on: Function,
  off: Function,
  emit: Function,

  // Auto-dispose
  autoDispose: {
    enabled: boolean,
    observer: MutationObserver|null,
    root: Element|null,
    pending: Set<Node>,
    scheduled: boolean,
    running: boolean,
    subtree: boolean
  },
  configureAutoDispose: Function,

  // Pipeline
  pipeline: { mode: "microtask"|"raf"|"idle", sliceMs: number },
  configurePipeline: Function,
  flushPipeline: Function,
  measure: Function,
  mutate: Function,

  // Directive lifecycle bridge
  directive: Function,

  // Core exports exposed for plugin convenience
  $: Function,
  DomX: Function,
  use: Function,

  // plus anything plugins add…
}
```

Grounded in: domx initialization, autoDispose exposure, pipeline exposure, directive bridge, and the final export bridge.

---

## **6.2 Auto-dispose snapshot (`domx.autoDispose`)**

Auto-dispose is **off by default** and must be enabled:

```js
import { domx } from "./domx.js";

domx.configureAutoDispose({ enabled: true });
console.log(domx.autoDispose);
```

Confirmed structure and fields:

* `enabled`: whether auto-dispose is active
* `observer`: the MutationObserver instance (or `null`)
* `root`: observed root element (defaults to `document.documentElement`)
* `pending`: `Set` of removed nodes awaiting disposal
* `scheduled`: whether a microtask flush is scheduled
* `running`: whether a flush is in progress
* `subtree`: observe subtree removals (default `true`) 

---

## **6.3 Pipeline snapshot (`domx.pipeline`)**

```js
import { domx } from "./domx.js";

console.log(domx.pipeline); // { mode, sliceMs }
```

Confirmed:

* Defaults:

  * `mode: "raf"` when RAF exists, otherwise `"microtask"`
  * `sliceMs: 7` 

---

# **7. Cleanup Trigger Matrix**

This matrix is the “final word” on what gets disposed **by DomX itself**.

> Note
> DomX cleanups only run when DomX decides to run them (or auto-dispose runs them). Merely removing DOM nodes manually does not automatically dispose unless auto-dispose is enabled.

## **7.1 What methods trigger cleanup?**

| Operation                                              |                    Descendant cleanups? | Root cleanups? | Notes                                                                                                                    |
| ------------------------------------------------------ | --------------------------------------: | -------------: | ------------------------------------------------------------------------------------------------------------------------ |
| `.cleanup(fn)`                                         |                                       — |              — | Registers a cleanup disposer per element.                                                                                |
| `.dispose()`                                           |                                   ✅ yes |          ✅ yes | Runs tree cleanup on each element in the collection.                                                                     |
| `.text(value)`                                         | ✅ yes (if element had element children) |           ❌ no | Clears children effects/listeners but keeps root cleanups.                                                               |
| `.html(value, { unsafe:false })`                       | ✅ yes (if element had element children) |           ❌ no | Safe path uses `textContent` (not HTML).                                                                                 |
| `.htmlUnsafe(value)` / `.html(value, { unsafe:true })` | ✅ yes (if element had element children) |           ❌ no | Unsafe HTML path, calls plugin HTML hooks.                                                                               |
| `.empty()`                                             | ✅ yes (if element had element children) |          ✅ yes | Clears everything + runs root cleanups too.                                                                              |
| `.remove()`                                            |                                   ✅ yes |          ✅ yes | Disposes tree then removes from DOM.                                                                                     |
| `.replaceWith(x)`                                      |        ✅ yes (descendants only, if any) |          ⚠️ no | **Does not call `runTreeCleanups(el)`** before replacement. Consider enabling auto-dispose or manually disposing first.  |
| Auto-dispose removal                                   |                                   ✅ yes |          ✅ yes | Runs when nodes are removed and remain disconnected at flush time.                                                       |

### Practical guidance (avoid leaks)

* If you have reactive bindings/effects on an element, prefer:

  * `.remove()` when you’re removing the element, or
  * `.dispose()` before replacing it, or
  * enable `domx.configureAutoDispose({ enabled:true })` if removals happen outside DomX (morphing, SSR hydration swaps, etc.).

---

## **7.2 One important edge case: `onClickOutside()` timing**

`onClickOutside()` adds the document click listener in a `setTimeout(..., 0)` and registers a cleanup to remove it. 

If the element is disposed **before** the timeout runs:

* cleanup executes early → `removeEventListener` does nothing (listener isn’t attached yet)
* timeout fires later → listener gets attached anyway → potential leak

> Warning
> If you use `onClickOutside()`, avoid creating-and-destroying the bound element within the same tick. If you need that behavior, wrap `onClickOutside()` so it checks a “still alive” flag before attaching. 

---

# **8. Reference Snippets (Devtools & Instrumentation)**

## **8.1 Log all DOM mutation phases**

```js
import { on } from "./domx.js";

const offStart = on("mutate:start", (ctx) => console.log("[mutate:start]", ctx));
const offEnd   = on("mutate:end",   (ctx) => console.log("[mutate:end]", ctx));

// later
offStart();
offEnd();
```

Phase bus is confirmed via `phase()` wrapper. 

---

## **8.2 Track inserts (for transitions, analytics, hydration debugging)**

```js
import { on } from "./domx.js";

on("insert:start", ({ el, parent, op }) => {
  console.log("[insert:start]", op, el, "→", parent);
});

on("insert:end", ({ el, parent, op }) => {
  console.log("[insert:end]", op, el, "→", parent);
});
```

Insert events are emitted only for `nodeType === 1` (Elements). 

---

## **8.3 Measure vs mutate pipeline logging**

```js
import { on, domx } from "./domx.js";

domx.configurePipeline({ mode: "raf", sliceMs: 7 });

on("pipeline:measure:start", (ctx) => console.log("measure batch:", ctx.count));
on("pipeline:mutate:start",  (ctx) => console.log("mutate batch:", ctx.count));
```

Pipeline flush emits `pipeline:<label>:start/end` in both fast and budgeted paths. 

---

## **8.4 Minimal plugin that instruments `onUpdate`**

```js
import { use } from "./domx.js";

use({
  onUpdate(el) {
    // called after many updates/binds
    el.dataset.updatedAt = String(Date.now());
  }
});
```

`onUpdate` is a convention-based hook that DomX calls via `plug("onUpdate", el)`. 

---

## **8.5 Observe directive lifecycle through DomX**

```js
import { on } from "./domx.js";

on("directive:mount:start", (meta) => console.log("directive mount start", meta));
on("directive:error", (meta) => console.warn("directive error", meta));
```

Directive lifecycle emission is done by the directives layer via DomX `emit`.

---

# **9. Summary**

This appendix gives you the concrete “reference sheet” for:

* what DomX calls a **collection**, a **cleanup**, and a **policy**
* how the **global bus** works (`on/off/emit`)
* the exact **event names and payload shapes** DomX emits
* the exact **plugin hook names** DomX currently invokes
* how the global bridge (`__DX__ / __DOMX__`) enables **prototype extension**
* and, critically, which operations **do or do not** trigger cleanup

All of these details are implemented directly in `domx.js` and the directives integration that uses DomX’s emitter.

---

Reply: “Begin Chapter 14” to continue.

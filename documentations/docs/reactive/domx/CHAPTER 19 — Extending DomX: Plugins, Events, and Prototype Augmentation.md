# **RawNode Reactive — `resources/assets/js/reactive/libs/domx.js` Documentation**

## **CHAPTER 19 — Extending DomX: Plugins, Events, and Prototype Augmentation**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **19.1 Extensibility Philosophy**

DomX is intentionally “small-core, big-surface”:

* **Small core**: a chainable `DomX` collection, safe DOM insertion defaults, cooperative scheduling, and deterministic cleanup.
* **Big surface**: multiple extension channels that let you add features without forking `domx.js`.

DomX offers four *first-class* extension mechanisms:

1. **Plugins** via `use(plugin)` (object-based, install/uninstall lifecycle) ✅ Confirmed 
2. **Global DomX event bus** via `on/off/emit` (phases and instrumentation) ✅ Confirmed 
3. **Prototype extension bridge** via `globalThis.__DX__ / __DOMX__` (build-free augmentation) ✅ Confirmed 
4. **Functional composition** via `.pipe()` (and cooperative `.batch()`) ✅ Confirmed 

> Note
> DomX’s extensibility is designed to be **safe to run in production**:
>
> * Plugin errors are swallowed (they do not crash the app). 
> * Event listeners on the DomX bus are swallowed (they do not crash the app). 

---

# **19.2 Mental Model: Where Extensions Hook In**

Most DomX operations follow a predictable flow:

```
Your code
  │
  ▼
DomX method call (e.g. .htmlUnsafe(), .on(), .append())
  │
  ├─► Phase bus (emit "mutate:start" / "mutate:end", etc.)
  │
  ├─► DOM work (set textContent / innerHTML / insert nodes / bind events)
  │
  └─► Plugin hooks (e.g. beforeHtml/afterHtml/onUpdate/onEventBind)
```

And extension installation flows like:

```
use(plugin) ──► PLUGS Set ──► plugin.install(domx)?
                      │
                      ├─► emit("plugin:install")
                      │
uninstall() ◄─────────┘
  ├─► plugin.uninstall(domx)?
  ├─► uninstall returned from install()?
  └─► emit("plugin:uninstall")
```

Key consequence:

* **Event bus is “broadcast”:** anyone can subscribe to phases like `mutate:start`.
* **Plugin hooks are “direct taps”:** DomX calls known hook names on installed plugin objects (if present). 

---

# **19.3 Extension Surface Reference**

## **19.3.1 Public extension APIs**

| Surface                | API                                                                   | What it’s for                                           | ✅ Confirmed |
| ---------------------- | --------------------------------------------------------------------- | ------------------------------------------------------- | ----------- |
| Plugin installer       | `use(plugin)`                                                         | Install/uninstall plugin objects; lifecycle + hook taps | ✅           |
| Global event bus       | `on(event, handler)` / `off(event, handler)` / `emit(event, payload)` | Instrumentation, phases, devtools, transitions          | ✅           |
| Shared namespace       | `domx`                                                                | Plugins can attach helpers (`domx.foo = …`)             | ✅           |
| Prototype bridge       | `globalThis.__DX__` / `globalThis.__DOMX__`                           | Add `DomX.prototype.*` methods without build tooling    | ✅           |
| Functional composition | `DomX#pipe(fn)`                                                       | Opt-in “micro-plugin” composition per call chain        | ✅           |

---

# **19.4 Extension Mechanism #1: The Plugin System (`use()`)**

DomX plugins are plain JavaScript objects installed by identity.

## **19.4.1 Signature**

```js
import { use } from "./domx.js";

/**
 * use(plugin:Object) -> () => void
 */
const uninstall = use(plugin);
```

### **Behavior guarantees**

* If `plugin` is not an object: returns a **no-op uninstaller**. 
* If `plugin` is already installed (same object identity): returns a function that **only removes it from the Set** (no lifecycle calls). 
* If `plugin.install(domx)` exists:

  * it is called once (wrapped in `try/catch`)
  * if it returns a function, that function is treated as “uninstall from install” and run later 
* When uninstalling (the returned function):

  * `plugin.uninstall(domx)` is called (if present)
  * the install-returned disposer is called (if present)
  * bus events `plugin:install` / `plugin:uninstall` are emitted 

> Warning
> If you call `use(plugin)` twice with the same plugin object and then call the **second** returned function, you only remove the plugin from the internal Set — you **do not** run `plugin.uninstall()` and you **do not** run the disposer returned by `install()`. 
>
> **Best practice:** install once, keep the first `uninstall` reference, call that.

---

## **19.4.2 Plugin object shape**

### **Lifecycle methods**

| Field       | Type                             | Called when      | Notes                                                            |
| ----------- | -------------------------------- | ---------------- | ---------------------------------------------------------------- |
| `install`   | `(domx) => void \| (() => void)` | At installation  | Returning a function is supported and is called on uninstall.    |
| `uninstall` | `(domx) => void`                 | During uninstall | Called **in addition** to the disposer returned by `install()`.  |

### **Hook taps (DomX calls these opportunistically)**

| Hook name        | When DomX calls it                            | Arguments                 |
| ---------------- | --------------------------------------------- | ------------------------- |
| `beforeHtml`     | Before `innerHTML = …` on unsafe HTML paths   | `(el, html)`              |
| `afterHtml`      | After `innerHTML = …` on unsafe HTML paths    | `(el)`                    |
| `onUpdate`       | After certain content/binding updates         | `(el)`                    |
| `onEventBind`    | When `.on()` binds a DOM event listener       | `(el, eventName)`         |
| `onDelegateBind` | When `.delegate()` binds a delegated listener | `(root, selector, type)`  |

> Note
> These hook taps are “best effort”. DomX calls them inside `try/catch`, and plugin errors are swallowed. 

---

## **19.4.3 Example A — Minimal plugin: update logger**

```js
import { use } from "./domx.js";

const logger = {
  onUpdate(el) {
    console.log("[DomX] updated:", el);
  },
};

const uninstall = use(logger);

// later:
// uninstall();
```

**What this observes (confirmed by code):**

* `.text(...)`, safe `.html(...)` (strings become text), `.empty()`, and reactive bindings call `plug("onUpdate", el)` in their implementations. 

**What it does NOT observe automatically:**

* Not every mutation calls `onUpdate` (for example, attribute/property/style/class methods don’t invoke it unless they explicitly call `plug("onUpdate")`, which most do not). 

---

## **19.4.4 Example B — Plugin with install lifecycle and event subscriptions**

This pattern is ideal when you want a plugin to subscribe to the DomX bus and cleanly unsubscribe on uninstall.

```js
import { use } from "./domx.js";

const profiler = {
  install(domx) {
    const stack = [];

    const offStart = domx.on("mutate:start", (ctx) => {
      stack.push({ t0: performance.now(), ctx });
    });

    const offEnd = domx.on("mutate:end", (ctx) => {
      const rec = stack.pop();
      if (!rec) return;
      const dt = performance.now() - rec.t0;
      console.log(`[DomX] mutate (${rec.ctx?.op ?? "?"}) took ${dt.toFixed(2)}ms`, rec.ctx);
    });

    // Return disposer from install() (DomX will call it on uninstall)
    return () => {
      offStart();
      offEnd();
    };
  },
};

const uninstall = use(profiler);

// later:
// uninstall();
```

This works because:

* `domx.on` exists and returns an unsubscribe function. 
* Many write operations wrap work in `phase("mutate", ctx, fn)` which emits `mutate:start` and `mutate:end` when listeners exist. 

---

# **19.5 Extension Mechanism #2: The DomX Event Bus (`on/off/emit`)**

DomX exposes a tiny global bus primarily for:

* **phase instrumentation** (start/end events)
* **devtools hooks**
* **transitions orchestration**
* **cross-module coordination** (e.g. directives emitting lifecycle events)

## **19.5.1 Signatures**

```js
import { on, off, emit } from "./domx.js";

/**
 * on(event, handler) -> () => void
 * off(event, handler) -> void
 * emit(event, payload) -> number
 */
```

### **Guarantees**

* `on()` returns an unsubscribe function; invalid input yields a no-op unsubscriber. 
* `emit()` returns the number of handlers iterated, and swallows handler errors. 

---

## **19.5.2 Built-in event names you can rely on**

### **A) Phase events**

These are emitted through `phase()` / `phaseAsync()` wrappers when listeners exist. 

| Event                                             | Emitted when                  | Payload shape (best-effort)                  |
| ------------------------------------------------- | ----------------------------- | -------------------------------------------- |
| `mutate:start` / `mutate:end`                     | Many DOM write methods        | `{ op, count, ... }` (varies per method)     |
| `remove:start` / `remove:end`                     | `.remove()`                   | `{ op:"remove", count }`                     |
| `htmlUnsafe:start` / `htmlUnsafe:end`             | `.html(..., { unsafe:true })` | `{ op:"html", count }` (as passed by caller) |
| `pipeline:measure:start` / `pipeline:measure:end` | Pipeline measure flush        | `{ op:"pipeline", label:"measure", count }`  |
| `pipeline:mutate:start` / `pipeline:mutate:end`   | Pipeline mutate flush         | `{ op:"pipeline", label:"mutate", count }`   |

> Note
> Payload objects are created by the caller. The only stable assumption is: it will be whatever DomX passed into `phase(name, ctx, fn)`. For most internal phases, `ctx.op` and `ctx.count` exist, but you should treat extra fields as optional. 

### **B) Insert events**

These are emitted by `emitInsertPhase()` during insert-style operations. 

| Event                         | Emitted when                                                        | Payload shape                                    |
| ----------------------------- | ------------------------------------------------------------------- | ------------------------------------------------ |
| `insert:start` / `insert:end` | `.append/.prepend/.before/.after/.replaceWith/.appendTo/.prependTo` | `{ el, parent, op }` (only for `nodeType === 1`) |

> Warning
> Insert events are emitted **only for Element nodes** (`nodeType === 1`). If the inserted “node” is a `DocumentFragment` (common when you insert an array or unsafe HTML that parses into a fragment), `insert:*` will not fire for each child element. 

### **C) Auto-dispose events**

When DomX auto-dispose is enabled, it emits `dispose:auto` for disposed elements (if there are listeners). 

| Event          | Emitted when                                   | Payload  |
| -------------- | ---------------------------------------------- | -------- |
| `dispose:auto` | Auto-dispose cleans an element leaving the DOM | `{ el }` |

### **D) Plugin lifecycle events**

| Event              | Emitted when                 | Payload       |
| ------------------ | ---------------------------- | ------------- |
| `plugin:install`   | After plugin install attempt | `{ plugin }`  |
| `plugin:uninstall` | After plugin uninstall       | `{ plugin }`  |

### **E) Directive lifecycle bridge events**

DomX exports `directivePhase(phase, meta)` and publishes it as `domx.directive(...)`, which emits:

* `directive:${phase}` with `meta` as payload. 

This is intentionally open-ended so other systems (compiler/morph/directives) can define their own phase strings.

---

## **19.5.3 Example A — Insert transitions (with the fragment caveat)**

```js
import $, { on } from "./domx.js";

on("insert:end", ({ el, op }) => {
  // Only element nodes fire this.
  el.classList.add("just-inserted");
  // remove the class later
  setTimeout(() => el.classList.remove("just-inserted"), 250);
});

const card = document.createElement("div");
card.className = "card";
card.textContent = "Hello!";

$("#list").append(card); // insert:end will fire (Element node)
```

**Gotcha:** if you do `$("#list").append(["a", "b"])`, the inserted node is a `DocumentFragment` created internally, so element-level insert events won’t fire. 

---

## **19.5.4 Example B — Observing pipeline usage**

```js
import { on, measure, mutate } from "./domx.js";

on("pipeline:measure:start", (ctx) => console.log("measure batch size:", ctx.count));
on("pipeline:mutate:start", (ctx) => console.log("mutate batch size:", ctx.count));

await measure(() => {
  // layout read
  return document.body.getBoundingClientRect().height;
});

await mutate(() => {
  // layout write
  document.body.dataset.touched = "1";
});
```

This works because `measure()` and `mutate()` enqueue tasks and flush them in groups. Phase events are emitted around batches. 

---

# **19.6 Extension Mechanism #3: The Prototype Extension Bridge (`__DX__ / __DOMX__`)**

DomX publishes a global bridge for build-free prototype augmentation.

## **19.6.1 What DomX publishes**

At module load, DomX ensures:

* `globalThis.__DX__` exists with `{ proto, wait, domx }`
* `__DX__.proto` is set to `DomX.prototype` once
* any queued callbacks in `__DX__.wait` are drained once
* `globalThis.__DOMX__` is set to the same object if not already defined 

## **19.6.2 Why this exists**

This bridge supports:

* `<script>`-driven environments (no bundler)
* extensions that load *before* `domx.js`
* extensions that load *after* `domx.js` (with a simple immediate-run pattern)

> Warning
> The wait queue is drained only when `domx.js` publishes the bridge. If you push into `__DX__.wait` *after* `domx.js` has loaded, nothing will automatically execute your callback. You must either run immediately or implement a “run now if proto exists” pattern (shown below). 

---

## **19.6.3 Example A — Safe “run now or queue” prototype extension**

```js
(function () {
  const G = globalThis;
  const DX = (G.__DX__ = G.__DX__ || { proto: null, wait: [], domx: null });

  function extend(proto) {
    if (proto.flash) return; // idempotent (avoid overwriting)

    proto.flash = function flash(ms = 250) {
      return this.each((el) => {
        el.style.transition = "opacity 120ms";
        el.style.opacity = "0.25";
        setTimeout(() => (el.style.opacity = "1"), ms);
      });
    };
  }

  // Run immediately if DomX already loaded; else queue.
  if (DX.proto) extend(DX.proto);
  else DX.wait.push(extend);
})();
```

Usage:

```js
import $ from "./domx.js";

$(".notice").flash(400);
```

---

## **19.6.4 Example B — Prototype extension that uses reactive effects safely**

If you add methods that create effects, you must ensure disposers get registered in DomX’s cleanup bucket.

**Important constraint:** internal `keepCleanup()` is not exported. Use the public cleanup API instead. 

```js
import { effect } from "./effect-shim.js"; // external dependency used by DomX bindings
import $ from "./domx.js";

(function () {
  const DX = (globalThis.__DX__ = globalThis.__DX__ || { proto: null, wait: [], domx: null });

  function extend(proto) {
    proto.bindVisible = function bindVisible(getter, display = "") {
      return this.each((el) => {
        const stop = effect(() => {
          el.style.display = getter() ? display : "none";
        });

        // Register cleanup for this element using public DomX API:
        $(el).cleanup(stop);
      });
    };
  }

  if (DX.proto) extend(DX.proto);
  else DX.wait.push(extend);
})();
```

Usage:

```js
import { signal } from "./effect-shim.js";
import $ from "./domx.js";

const open = signal(false);

$("#menu").bindVisible(open);
$("#toggle").on("click", () => open.set((v) => !v));
```

---

# **19.7 Extension Mechanism #4: Functional Extensions with `.pipe()`**

When you don’t need global installation, `.pipe()` is the cleanest “micro-extension” tool.

## **19.7.1 Example A — Inline extension (no plugins required)**

```js
import $ from "./domx.js";

$(".item").pipe((dx) => {
  dx.addClass("ready")
    .css("opacity", 1)
    .on("click", (e) => console.log("clicked", e.currentTarget));
});
```

This is ideal for:

* local normalization
* conditional decoration
* “just here” utilities

---

## **19.7.2 Example B — Reusable pipe helper**

```js
import $ from "./domx.js";

export function selectable(dx) {
  return dx.addClass("selectable").on("click", (e) => {
    e.currentTarget.classList.toggle("selected");
  });
}

// usage
$(".row").pipe(selectable);
```

---

# **19.8 Best Practices for Extensions**

## **19.8.1 Design rules that keep DomX predictable**

* **Be idempotent:** check if a method/key already exists before defining it.
* **Don’t overwrite core methods:** prefer new names (`flash`, `bindVisible`, `enter`, `leave`, etc.).
* **Keep hooks fast:** `onUpdate` can be hot; avoid heavy work there. 
* **Prefer bus phases for instrumentation:** `mutate:*` and `pipeline:*` are designed for devtools and profiling. 
* **Register cleanups:** if you create effects, observers, or timers per element, ensure they are disposed via `.cleanup()` or existing DomX methods that auto-register cleanups (like `.on()`). 
* **Avoid “security by plugin”:** `beforeHtml` is a notification tap; it cannot reliably prevent unsafe insertion because DomX sets `innerHTML` immediately afterward. Prefer `.bindHtml(..., { sanitize })` or sanitize at the call site. 

## **19.8.2 Recommended extension patterns**

### **Pattern A — Install-time event subscriptions**

Use `install(domx) { return () => unsub(); }` (clean and self-contained). 

### **Pattern B — Namespace helpers**

Attach helpers onto `domx` so other modules can call them without importing your plugin directly:

* `domx.enter = (el) => …`
* `domx.leave = (el) => …` 

### **Pattern C — Prototype methods for fluent chains**

Use the `__DX__` bridge so your methods work even in build-free script environments. 

---

# **19.9 Debugging Extensions: Symptom → Cause → Fix**

| Symptom                                                               | Most likely cause                                                                         | Fix                                                                                     |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Your plugin’s `uninstall()` never runs                                | You called `use(plugin)` twice and kept the *second* returned function (delete-only path) | Install once; store the first uninstaller; call it.                                     |
| `beforeHtml` never fires                                              | You used safe HTML path (`.html("...")` defaults to safe text)                            | Use `.htmlUnsafe(...)` / `.html(...,{unsafe:true})` or `.bindHtml(...,{unsafe:true})`.  |
| `insert:end` never fires for a multi-node insert                      | You inserted a `DocumentFragment` (arrays / unsafe HTML parsing into fragments)           | Insert real Element nodes one-by-one, or rely on `mutate:*` instead.                    |
| Your prototype extension “wait” callback never runs                   | You pushed into `__DX__.wait` after DomX already drained the queue                        | Use “run now if proto exists, else queue” pattern.                                      |
| Your extension leaks memory (effects keep running after node removal) | You created an effect/observer and never registered cleanup                               | Use `$(el).cleanup(disposer)` or rely on DomX methods that auto-register cleanups.      |
| Bus listeners throw but nothing appears                               | DomX swallows handler exceptions by design                                                | Wrap your handler with explicit logging, or add your own `try/catch` logs.              |

---

# **19.10 Summary**

In this chapter you learned how to extend DomX without forking it:

* **Plugins (`use()`)** for installable behavior and deterministic hook points. 
* **Event bus (`on/off/emit`)** for phases, instrumentation, and cross-module orchestration. 
* **Prototype bridge (`__DX__ / __DOMX__`)** for build-free method augmentation. 
* **`.pipe()`** for local “micro-extension” composition. 

Reply: “Begin Chapter 20” to continue.

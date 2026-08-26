# **RawNode Reactive — domx.js Documentation**

## **CHAPTER 15 — Extending DomX: Plugins, Hook Bus, and the Prototype Bridge**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **15.1 Extension Philosophy**

DomX is designed to be extended without forking the core file. Instead of a heavyweight plugin runtime, it exposes **small, deterministic extension points** that keep core operations fast and predictable:

* **Plugin hooks** (a tiny “hook bus” called via `plug(...)`)
* **An internal event bus** (`on/off/emit`) for instrumentation and tooling
* **A global prototype bridge** (`globalThis.__DX__`) for safely adding chainable methods
* **A global namespace object** (`domx`) that plugins can augment with utilities

These mechanisms are intentionally minimal, but powerful enough to support logging, analytics, devtools, transitions/animation helpers, policy enforcement, and custom chain extensions. 

---

# **15.2 Extension Surface Map**

| Extension Mechanism                 | Primary Use                          | When to Choose It                                                             | What It Can Touch                                                           |
| ----------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `use(plugin)` plugin bus            | Observe/act on DomX operations       | You want “tap points” (update hooks, HTML hooks, event-bind hooks)            | Plugin hook methods like `onUpdate`, `beforeHtml`, etc.                     |
| `on(event, handler)` event bus      | Instrumentation & tooling            | You want timings, counts, lifecycle events, or directive lifecycle monitoring | Events like `mutate:start/end`, `insert:start/end`, `plugin:install`, etc.  |
| `__DX__.proto` bridge               | Add fluent chain methods             | You want `$(".x").myMethod()` everywhere                                      | Extends `DomX.prototype` safely (queueable)                                 |
| `domx` namespace augmentation       | Add shared utilities                 | You want `domx.myUtil(...)` or `domx.myFeature = ...`                         | Adds properties on the exported `domx` object                               |
| Functional composition: `.pipe(fn)` | One-off “extensions” without globals | You want local composition instead of global patching                         | Runs a function with the current `DomX` instance and returns it             |

---

# **15.3 The Plugin Bus: `use(plugin)`**

## **15.3.1 What `use()` Accepts**

A plugin is any **plain object**. If it has an `install(domx)` method, DomX calls it when registered. If it has `uninstall(domx)`, DomX calls it when unregistered via the disposer. 

```js
import { use } from "./domx.js";

const myPlugin = {
  install(domx) {
    // Optional: called once at registration time
  },
  uninstall(domx) {
    // Optional: called when disposed (see nuance below)
  },
  onUpdate(el) {
    // Optional: hook
  }
};

const off = use(myPlugin);
// later...
off();
```

## **15.3.2 Idempotency + Disposer Semantics (Important Nuance)**

DomX stores plugins in an internal `Set`. If you call `use(plugin)` twice with the **same object**, DomX treats it as already installed and returns a disposer that **only removes it from the Set**—it does **not** call `uninstall()` and does **not** emit `plugin:uninstall`. 

That means:

* First `use(p)`:

  * Adds plugin
  * Calls `p.install(domx)` (if present)
  * Emits `plugin:install`
  * Returns a disposer that (when called) runs uninstall logic + emits `plugin:uninstall` 

* Second `use(p)` (same object):

  * Returns `() => PLUGS.delete(p)` only 

**Best practice:** treat `use(plugin)` as a “register once” operation, and keep your returned disposer.

## **15.3.3 Install Return Value: “Uninstall From Install”**

If `plugin.install(domx)` returns a function, DomX stores it and calls it during uninstall *in addition to* calling `plugin.uninstall(domx)` (if present). 

This enables plugins to encapsulate setup/teardown cleanly:

```js
const plugin = {
  install(domx) {
    const off = domx.on("mutate:end", (ctx) => console.log("mutate done", ctx));
    return () => off(); // returned disposer
  },
  uninstall(domx) {
    console.log("plugin uninstall called");
  }
};

const stop = use(plugin);
stop(); // calls returned disposer AND plugin.uninstall(...)
```

---

# **15.4 Plugin Hooks: What Exists and When They Fire**

Internally, DomX calls `plug(name, ...args)` at specific points. `plug(...)` iterates every installed plugin and calls `plugin[name](...args)` if it exists. Errors thrown by plugins are swallowed to prevent a bad plugin from crashing the UI. 

## **15.4.1 Hook Reference Table**

| Hook                                        | Trigger                                       | Parameters                                          | Notes                                                                                                                                               |
| ------------------------------------------- | --------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onUpdate(el)`                              | After many DOM updates & reactive binds       | `(Element el)`                                      | Fired after `.text()`, `.html()` (safe and unsafe), `.empty()`, and reactive binding updates like `.bindText()`, `.bindHtml()`, `.bindAttr()` etc.  |
| `beforeHtml(el, html)`                      | Right before *unsafe* HTML injection          | `(Element el, any html)`                            | Called only for unsafe HTML paths (`.html(..., {unsafe:true})` and `.bindHtml(...,{unsafe:true})`).                                                 |
| `afterHtml(el)`                             | Right after *unsafe* HTML injection           | `(Element el)`                                      | Same scope as `beforeHtml`.                                                                                                                         |
| `onEventBind(el, eventName)`                | When `.on()` binds a listener                 | `(Element el, string eventName)`                    | Called once per event name (supports space-separated types).                                                                                        |
| `onDelegateBind(root, selector, eventType)` | When `.delegate()` binds a delegated listener | `(Element root, string selector, string eventType)` | Delegation uses capture by default (`{ capture: true }`).                                                                                           |

## **15.4.2 Hooks Are Observational (Not Transformational)**

Hook return values are **ignored**. So:

* `beforeHtml(el, html)` cannot “return sanitized html” to DomX.
* If you need transform/sanitization, use **built-in sanitization** where available (e.g., `.bindHtml(getter, { unsafe: true, sanitize })`). 

---

# **15.5 Writing Robust Plugins**

## **15.5.1 Example: Update Highlighter Plugin**

```js
import { use } from "./domx.js";

const highlightUpdates = {
  onUpdate(el) {
    // Keep it light: onUpdate can fire often
    el.classList.add("dx-updated");
    queueMicrotask(() => el.classList.remove("dx-updated"));
  }
};

use(highlightUpdates);
```

This is safe because plugin errors are swallowed, and `onUpdate` is intentionally a low-friction signal that “DomX touched this element.” 

## **15.5.2 Example: HTML Post-Processing Plugin (After Unsafe HTML)**

Since `beforeHtml` can’t modify the string being inserted, a practical pattern is to **sanitize/normalize the DOM after insertion**.

```js
import { use } from "./domx.js";

use({
  afterHtml(el) {
    // Example only: remove script tags (NOT a complete sanitizer)
    el.querySelectorAll("script").forEach(s => s.remove());
  }
});
```

DomX calls `afterHtml` only on unsafe HTML operations. 

> **Security note:** “removing `<script>` tags” is not a full XSS defense. For real security, rely on a proven sanitization strategy—preferably *before* calling DomX unsafe APIs, or via `.bindHtml(..., { sanitize })` where supported. 

## **15.5.3 Example: Telemetry for Event Binding**

```js
import { use } from "./domx.js";

use({
  onEventBind(el, type) {
    // Track only certain events
    if (type === "click") {
      // e.g., increment a counter
    }
  },
  onDelegateBind(root, selector, type) {
    // Delegated listener registered
  }
});
```

These hooks are triggered exactly where `.on()` and `.delegate()` register listeners. 

---

# **15.6 The Event Bus: `on/off/emit` for Instrumentation**

Beyond plugins, DomX exposes a generic event bus:

* `on(event, handler)` registers and returns an unsubscribe function
* `off(event, handler)` unregisters
* `emit(event, payload)` calls all handlers and returns the number invoked (errors swallowed) 

## **15.6.1 Phase Events: `name:start` / `name:end`**

DomX wraps many operations in `phase(name, ctx, fn)`, emitting:

* `${name}:start`
* `${name}:end`

Only if listeners exist (fast-path optimization). 

Examples you can observe in practice:

* `mutate:start/end` (many mutating APIs)
* `remove:start/end`
* `htmlUnsafe:start/end`
* `pipeline:measure:start/end`
* `pipeline:mutate:start/end` 

### Example: Mutation Timing

```js
import { on } from "./domx.js";

const offStart = on("mutate:start", (ctx) => performance.mark("dx-mutate-start"));
const offEnd = on("mutate:end", (ctx) => {
  performance.mark("dx-mutate-end");
  performance.measure("dx mutate", "dx-mutate-start", "dx-mutate-end");
});

// later: offStart(); offEnd();
```

## **15.6.2 Insert Lifecycle Events: `insert:start` / `insert:end`**

Insertions emit `insert:${phase}` events (phase is `"start"` or `"end"`). Each emitted payload is shaped like:

```js
{ el: Element, parent: Node|null, op: string }
```

Events are only emitted for **Element nodes**. 

Insert operations call these hooks around DOM insertion (e.g., `appendTo`, `prependTo`). 

### Example: Animate Elements When Inserted

```js
import { on } from "./domx.js";

on("insert:end", ({ el, op }) => {
  // Add a class for CSS transitions
  el.classList.add("just-inserted");
  requestAnimationFrame(() => el.classList.remove("just-inserted"));
});
```

> **Gotcha:** Insert events are emitted per inserted **Element** node. If you insert a `DocumentFragment`, the fragment itself is not an `Element`, so it won’t emit directly. 

## **15.6.3 Plugin Lifecycle Events**

The plugin system emits:

* `plugin:install` with `{ plugin }`
* `plugin:uninstall` with `{ plugin }` 

This is useful for devtools that want to reflect “extensions currently active.”

---

# **15.7 Directive Lifecycle Events (Integration Point)**

If you use the directives layer (`directives.js`), it emits events on the same DomX event bus in the form:

* `directive:${phase}` (examples include `mount:start`, `mount:end`, etc., depending on directive implementation)

This is done by calling DomX’s `emit` directly with `directive:${phase}`. 

This makes it possible to build tooling that listens to directive lifecycles *without* coupling to the directive runtime.

---

# **15.8 Extending the DomX Namespace: `domx.*`**

DomX exports a plain namespace object called `domx` and then assigns core entry points onto it (e.g., `domx.$`, `domx.DomX`, `domx.use`, `domx.on`, etc.). 

Plugins can use `install(domx)` to attach new utilities:

```js
import { use } from "./domx.js";

use({
  install(domx) {
    domx.flash = (el, ms = 150) => {
      el.classList.add("flash");
      setTimeout(() => el.classList.remove("flash"), ms);
    };
  },
  uninstall(domx) {
    delete domx.flash;
  }
});
```

This pattern is ideal for “global helpers” that shouldn’t be chain methods.

---

# **15.9 Prototype Extension Bridge: `globalThis.__DX__` and `__DX__.proto`**

DomX publishes a **global bridge** to safely extend the fluent API:

* Creates/uses `globalThis.__DX__` with `{ proto, wait, domx }`
* Sets `__DX__.proto = DomX.prototype` once
* Drains `__DX__.wait` once (calling queued functions with the prototype)
* Exposes `__DX__.domx = domx`
* Also sets `globalThis.__DOMX__` as an alias to `__DX__` 

## **15.9.1 Safe “Works Before or After DomX Loads” Extension Pattern**

```js
// extension-flash.js
const G = globalThis;

// Provide a stub if this runs before domx.js
G.__DX__ = G.__DX__ || { proto: null, wait: [], domx: null };

function extend(proto) {
  if (proto.flash) return; // avoid collisions
  proto.flash = function flash(className = "flash", ms = 150) {
    return this.each((el) => {
      el.classList.add(className);
      setTimeout(() => el.classList.remove(className), ms);
    });
  };
}

// If DomX already loaded, proto is available immediately.
// Otherwise queue until domx.js assigns proto and drains wait.
if (G.__DX__.proto) extend(G.__DX__.proto);
else G.__DX__.wait.push(extend);
```

After this is loaded:

```js
import $ from "./domx.js";
import "./extension-flash.js";

$(".notice").flash();
```

## **15.9.2 When to Prefer Prototype Extensions**

Use `__DX__.proto` when you want:

* `$(".x").myMethod()` everywhere
* A stable, chainable method
* To integrate cleanly with DomX cleanup patterns

For example, your custom method can register teardown handlers using `.cleanup(fn)` (a first-class DomX API). 

---

# **15.10 Functional Extensions: `.pipe(fn)`**

When you want extension-like behavior **without** registering globals (plugin/prototype), use `.pipe(fn)`:

* Calls `fn(this)` if `fn` is a function
* Returns `this` for fluent chaining 

```js
import $ from "./domx.js";

$(".card")
  .pipe(dx => dx.addClass("ready"))
  .pipe(dx => dx.find(".title").text("Hello"));
```

This pattern is excellent for local composition and avoids “global mutation” entirely.

---

# **15.11 Performance Guidance for Extensions**

## **15.11.1 Keep Hot Hooks Lightweight**

`onUpdate` can fire frequently (reactive effects, repeated binding updates, high-volume UI changes). If your plugin needs heavier processing:

* Defer via `queueMicrotask`, `requestAnimationFrame`, or `domx.measure/mutate` pipeline
* Filter aggressively (by tag, class, nearest container, etc.) 

## **15.11.2 Prefer the Event Bus for Profiling**

The `phase(...)` helper short-circuits when there are no listeners, minimizing overhead in production when instrumentation is off. This makes it safe to leave phase wiring in place. 

## **15.11.3 Expect Plugin Errors to Be Swallowed**

DomX intentionally isolates plugin exceptions (and bus handler exceptions) so the UI keeps running. That’s great for resilience, but it means:

* You should add your own logging inside plugins if failures matter.
* Don’t rely on “an exception stops the operation” semantics—it won’t. 

---

# **15.12 Chapter Summary**

In this chapter you learned how to extend DomX through four production-safe mechanisms:

* **Plugins** via `use(plugin)` and deterministic hook points (`onUpdate`, `beforeHtml`, etc.) 
* **Instrumentation** via the event bus (`on/off/emit`) and `phase`-style start/end events 
* **Chain extensions** via the global `__DX__.proto` bridge (queueable, race-safe) 
* **Non-global composition** via `.pipe(fn)` for local extension patterns 

---

Reply: **“Begin Chapter 16”** to continue.

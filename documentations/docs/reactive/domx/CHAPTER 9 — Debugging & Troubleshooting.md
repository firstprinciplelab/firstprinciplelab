# **Rawnode Reactive DomX — `resources/assets/js/reactive/libs/domx.js` Documentation**

## **CHAPTER 9 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is your **field manual** for diagnosing issues in **DomX**:

* Why an update didn’t happen (signals/effects/bindings)
* Why cleanup didn’t run (leaks, removed nodes, morphing)
* Why the UI stutters (pipeline policy, list reconciliation, time slicing)
* How to instrument DomX safely (event bus, phases, plugins)
* How to inspect runtime state (`domx.policy`, `domx.pipeline`, `domx.autoDispose`, global bridge)

DomX is designed to **never throw from orchestration surfaces** (the global event bus and plugin hooks are “never-throw”), which is fantastic for production stability — but it means you need the right debugging techniques to surface problems quickly. 

---

# **2. Observability: What DomX Exposes for Debugging**

DomX gives you three first-class debugging surfaces:

1. **Global event bus:** `on(event, handler)`, `off(event, handler)`, `emit(event, payload)`
2. **Phase instrumentation:** predictable `*:start` / `*:end` events around key operations (mutations, pipeline runs, remove, etc.)
3. **Plugin hooks:** optional plugin object methods that DomX calls during important moments (`onUpdate`, `beforeHtml`, …)

Additionally, it publishes a **global bridge** for devtools/extension code (`__DX__` / `__DOMX__`). 

---

## **2.1 DomX Global Event Bus**

### **API**

```js
import $, { on, off, emit } from "./domx.js";
```

* `on(event, handler) -> () => void`
  Subscribes. Returns an unsubscribe function.
* `off(event, handler) -> void`
  Unsubscribes.
* `emit(event, payload) -> number`
  Emits to all listeners, **swallows listener exceptions**, returns number of listeners invoked.

> Note
> Bus handlers are called inside `try { fn(payload) } catch {}` — errors inside listeners will not crash your app. If you want visibility, you must log explicitly. 

---

## **2.2 Phase Events (`*:start` and `*:end`)**

Many DomX operations are wrapped by an internal `phase(name, ctx, fn)` helper that emits:

* `${name}:start` with context
* `${name}:end` with same context (in a `finally`)

Key phase names you can rely on (✅ confirmed in code):

| Phase Name                   | When it fires                                                      | Context payload                             |
| ---------------------------- | ------------------------------------------------------------------ | ------------------------------------------- |
| `mutate:start/end`           | Most DOM writes (`text`, `attr`, `css`, `class`, insert ops, etc.) | `{ op, count, ... }` varies per call        |
| `remove:start/end`           | `.remove()`                                                        | `{ op:"remove", count }`                    |
| `htmlUnsafe:start/end`       | `.html(v, { unsafe:true })`                                        | `{ op:"html", count }`                      |
| `pipeline:measure:start/end` | Pipeline flush for reads (layout reads)                            | `{ op:"pipeline", label:"measure", count }` |
| `pipeline:mutate:start/end`  | Pipeline flush for writes                                          | `{ op:"pipeline", label:"mutate", count }`  |

These events only fire if there are listeners — DomX checks whether listeners exist before emitting to keep overhead tiny. 

---

## **2.3 Insert Events (`insert:start` / `insert:end`)**

Insertion helpers (`append`, `prepend`, `before`, `after`, `replaceWith`, `appendTo`, `prependTo`) emit:

* `insert:start`
* `insert:end`

…but only for nodes that are **Element nodes** (`nodeType === 1`). 

> Warning
> If you append a **DocumentFragment** (e.g. unsafe HTML via `<template>`), insert events **will not fire for the fragment’s children**, because DomX checks `n.nodeType === 1` on the node passed to the emitter — not on fragment descendants. 

---

## **2.4 Auto-Dispose Event (`dispose:auto`)**

If you enable auto-dispose, DomX emits:

* `dispose:auto` with `{ el }`

when it runs cleanup for removed elements (best-effort; non-blocking; safe for “remove then reinsert” moves). 

---

## **2.5 Directive Lifecycle Events (`directive:*`)**

DomX exports `directivePhase(phase, meta)`, and also exposes it as `domx.directive`. It emits:

* `directive:${phase}`

Example phases (not enforced by DomX; up to compiler/directives layer):

* `directive:mount:start`, `directive:mount:end`
* `directive:update:start`, `directive:update:end`
* `directive:unmount:start`, `directive:unmount:end`
* `directive:error`

`directives.js` (the directive engine) uses DomX’s `emit()` to publish these lifecycle events for tooling/plugins.  

---

## **2.6 Plugin Hooks vs Bus Events**

DomX has two “plugin-like” mechanisms:

### A) **Bus events** (subscribe with `on(...)`)

* Great for **devtools**, instrumentation, logging, tracing.
* “Never-throw” (swallows exceptions).

### B) **Plugin object hooks** (install with `use(plugin)`)

A plugin can implement any of these methods (✅ confirmed calls in DomX):

| Plugin method                          | Called when                                          |
| -------------------------------------- | ---------------------------------------------------- |
| `install(domx)`                        | once on `use(plugin)`                                |
| `uninstall(domx)`                      | on uninstaller call                                  |
| `onUpdate(el)`                         | after many DOM writes and reactive updates           |
| `beforeHtml(el, value)`                | right before `.htmlUnsafe(...)` / unsafe bind writes |
| `afterHtml(el)`                        | right after unsafe HTML write                        |
| `onEventBind(el, type)`                | after `.on(...)` binds a DOM event                   |
| `onDelegateBind(root, selector, type)` | after `.delegate(...)` binds                         |

Plugins are stored by object identity; `use(plugin)` is idempotent. All plugin calls are wrapped in `try/catch` (“never-throw”). DomX also emits bus events:

* `plugin:install`
* `plugin:uninstall`

with `{ plugin }` payload. 

---

## **2.7 Inspectable Runtime State**

These are the pieces of DomX state you can inspect directly:

| Where                                       | What you get                         | Why it matters                         |
| ------------------------------------------- | ------------------------------------ | -------------------------------------- |
| `domx.policy`                               | scheduler policy `{ mode, sliceMs }` | affects `.batch(...)` and time-slicing |
| `domx.pipeline`                             | pipeline policy `{ mode, sliceMs }`  | affects `measure/mutate` scheduling    |
| `domx.autoDispose`                          | live auto-dispose state object       | enabled? pending nodes? running?       |
| `domx.$`                                    | the `$()` selector function          | plugin/tooling access                  |
| `domx.DomX`                                 | the class constructor                | prototype extensions, debugging        |
| `globalThis.__DX__` / `globalThis.__DOMX__` | `{ proto, wait, domx }`              | devtools bridge                        |

The global bridge is published automatically and is safe/idempotent. 

---

# **3. Drop-In Debug Instrumentation**

## **3.1 Log All Mutations (The “What changed?” tracer)**

```js
import $, { on } from "./domx.js";

const offMutStart = on("mutate:start", (ctx) => {
  console.debug("[domx] mutate:start", ctx);
});
const offMutEnd = on("mutate:end", (ctx) => {
  console.debug("[domx] mutate:end", ctx);
});

// Later:
// offMutStart(); offMutEnd();
```

You’ll see contexts like `{ op:"text", count: 3 }`, `{ op:"attr", name:"aria-busy", count: 1 }`, etc. (The exact shape depends on the caller; the stable thing is `op` and `count` for most operations.) 

---

## **3.2 Trace Insertions / Removals**

```js
import $, { on } from "./domx.js";

on("insert:start", ({ el, parent, op }) => {
  console.debug("[domx] insert:start", op, el, "→ parent:", parent);
});

on("insert:end", ({ el, parent, op }) => {
  console.debug("[domx] insert:end", op, el, "→ parent:", parent);
});

on("remove:start", (ctx) => console.debug("[domx] remove:start", ctx));
on("remove:end", (ctx) => console.debug("[domx] remove:end", ctx));
```

> Note
> Insert events only fire for **Element** nodes. If you append text nodes or fragments, you won’t see insert events for those. 

---

## **3.3 Debug Layout Thrash with the Pipeline**

If you suspect your UI stutters due to layout reads/writes interleaving:

```js
import $, { on, configureDomxPipeline } from "./domx.js";

// Prefer raf in the browser to align with paints
configureDomxPipeline({ mode: "raf", sliceMs: 7 });

on("pipeline:measure:start", (ctx) => console.debug("[domx] pipeline measure start", ctx));
on("pipeline:measure:end",   (ctx) => console.debug("[domx] pipeline measure end", ctx));
on("pipeline:mutate:start",  (ctx) => console.debug("[domx] pipeline mutate start", ctx));
on("pipeline:mutate:end",    (ctx) => console.debug("[domx] pipeline mutate end", ctx));
```

Now force code paths to use `measure/mutate` (directly or via `.measure(fn)` / `.mutate(fn)`):

```js
const box = $("#box");

await box.measure(() => box.el.getBoundingClientRect());
await box.mutate(() => box.addClass("ready"));
```

`measure()` and `mutate()` return Promises; failures in queued tasks reject those promises (task execution is wrapped with `try/catch`). 

---

## **3.4 Build a “Devtools Plugin” (Hook-level logging)**

```js
import $, { use } from "./domx.js";

const devtoolsPlugin = {
  install(domx) {
    console.debug("[domx plugin] installed", domx.policy, domx.pipeline);
  },
  uninstall() {
    console.debug("[domx plugin] uninstalled");
  },

  onUpdate(el) {
    console.debug("[domx plugin] onUpdate", el);
  },
  beforeHtml(el, html) {
    console.debug("[domx plugin] beforeHtml", el, html);
  },
  afterHtml(el) {
    console.debug("[domx plugin] afterHtml", el);
  },
  onEventBind(el, type) {
    console.debug("[domx plugin] onEventBind", type, el);
  },
  onDelegateBind(root, selector, type) {
    console.debug("[domx plugin] onDelegateBind", type, selector, root);
  },
};

const uninstall = use(devtoolsPlugin);

// Later:
// uninstall();
```

> Tip
> This is a great place to detect unsafe patterns, like accidental `.htmlUnsafe()` usage or repeated event bindings. 

---

# **4. Troubleshooting Matrix (Symptom → Cause → Fix)**

| Symptom                                                                          | Likely Cause                                                                                                                               | Fix                                                                                                                                                                 |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reactive bindings don’t update (`.bindText`, `.bindAttr`, `.model`, `.bindList`) | You passed a non-function (e.g. a value instead of a signal/getter), or your reactive engine isn’t wired                                   | Ensure `sig` is callable (`() => value`) and comes from `effect-shim` / `reactivity`. For two-way `.model()`, the signal must also have `.set`.                     |
| `.model()` does nothing                                                          | `sig` is not a “settable signal” (must be function with `.set`)                                                                            | Use a real signal (`signal(...)`) or provide an adapter that matches `{ ():T, set(next):void }`.                                                                    |
| Memory leak after DOM nodes removed by *other code* (morph/replace)              | Cleanups stored in DomX’s internal WeakMap are never run because removal didn’t go through DomX APIs                                       | Enable `configureDomxAutoDispose({ enabled:true })` or ensure you call `$(node).dispose()` before removal.                                                          |
| Auto-dispose enabled but still leaks                                             | You’re removing nodes outside the observed root, or nodes are being moved/reinserted (so DomX skips disposal), or you removed non-elements | Confirm `domx.autoDispose.root` and `subtree`. Auto-dispose only targets removed Element/Fragment nodes, and it skips nodes that are still connected.               |
| “Insert” instrumentation doesn’t fire for HTML strings                           | You used safe insertion (strings → Text nodes) or fragment insertion                                                                       | Use `unsafe:true` if you truly want HTML (and then insert events still won’t fire for fragment children). For element-level insert events, insert actual Elements.  |
| `.html(v)` shows literal `<div>` text instead of rendering HTML                  | Safe-by-default behavior: `.html()` is only real HTML when `{ unsafe:true }`                                                               | Use `.htmlUnsafe(v)` / `.html(v, { unsafe:true })` intentionally, and consider `sanitize(...)` if binding user content.                                             |
| DOMContentLoaded callback via `$(fn)` silently “fails”                           | Errors inside `$(fn)` callbacks are swallowed                                                                                              | Wrap your code with explicit `try/catch` and `console.error`, or avoid throwing inside that callback.                                                               |
| Jank when binding large lists                                                    | Your list is huge; reconciliation is doing many inserts/moves                                                                              | For very large lists, ensure keys are stable; DomX budget-slices reorder when list length ≥ 400. Consider virtualization patterns.                                  |
| Pipeline tasks seem delayed                                                      | Pipeline mode is `idle` or you’re scheduling many tasks faster than they can flush                                                         | Change pipeline policy (`configureDomxPipeline({ mode:"raf" })`) and await `flushDomxPipeline()` in tests.                                                          |
| Event handlers multiply over time                                                | You’re binding repeatedly without disposing / replacing nodes without running cleanups                                                     | Bind via DomX and rely on cleanup + `.dispose()` or auto-dispose. Use instrumentation `onEventBind` to detect duplicate wiring.                                     |

---

# **5. Common Mistakes (and How to Prove Them Quickly)**

## **5.1 “My binding runs once but never updates”**

**What’s happening:** `.bindText(sig)` creates an `effect(() => ...)` that calls `sig()` to track dependencies. If `sig` doesn’t read a reactive value, nothing re-triggers.  

**Quick proof:**

```js
import $, { on } from "./domx.js";
import { signal } from "./effect-shim.js";

const count = signal(0);

on("mutate:start", (ctx) => console.debug("[mutate]", ctx));

$("#out").bindText(() => `count=${count()}`); // ✅ getter reads signal

setInterval(() => count.set((n) => n + 1), 1000);
```

If you accidentally wrote `.bindText(count())` (calling the signal immediately), you’d pass a number and it would explode inside the effect. The reactive engine will likely report an error to console (depending on core error handling).  

---

## **5.2 “Cleanup didn’t run”**

DomX tracks cleanup functions per element in an internal `WeakMap`. Cleanup is triggered when:

* you call `.dispose()` (root + descendants)
* you call `.remove()` (deep dispose before removal)
* you call `.empty()`, `.text(v)`, `.html(v, ...)`, `.replaceWith(...)` and the element had descendants (descendant cleanups run)
* auto-dispose detects the element leaving the DOM (if enabled) 

**Quick proof pattern:**

```js
import $ from "./domx.js";

const el = document.createElement("div");
document.body.appendChild(el);

$(el).cleanup(() => console.log("cleanup fired"));

$(el).remove(); // should print "cleanup fired"
```

If you remove `el` with `el.remove()` (native DOM) instead of `$(el).remove()`, cleanup only fires if you enabled auto-dispose. 

---

## **5.3 “My `measure()` and `mutate()` tasks never run”**

Pipeline tasks are queued and flushed based on `PIPE_POLICY.mode`:

* `"raf"` (default when `requestAnimationFrame` exists)
* `"microtask"`
* `"idle"` (if `requestIdleCallback` exists)

**Quick proof:**

```js
import { measure, mutate, flushDomxPipeline } from "./domx.js";

measure(() => console.log("read 1"));
mutate(() => console.log("write 1"));

await flushDomxPipeline(); // forces a flush ASAP
```

If `flushDomxPipeline()` resolves, your tasks ran. If they threw, the returned promises from `measure/mutate` reject. 

---

# **6. Logging Hooks / Events Emitted (Reference)**

## **6.1 Bus Events You Can Subscribe To (✅ Confirmed)**

| Event                                             | Emitted when                                   | Payload shape                               |
| ------------------------------------------------- | ---------------------------------------------- | ------------------------------------------- |
| `mutate:start` / `mutate:end`                     | Most DOM writes                                | `{ op, count, ... }`                        |
| `remove:start` / `remove:end`                     | `.remove()`                                    | `{ op:"remove", count }`                    |
| `htmlUnsafe:start` / `htmlUnsafe:end`             | `.html(..., { unsafe:true })`                  | `{ op:"html", count }`                      |
| `insert:start` / `insert:end`                     | insert operations                              | `{ el, parent, op }`                        |
| `pipeline:measure:start` / `pipeline:measure:end` | pipeline flush                                 | `{ op:"pipeline", label:"measure", count }` |
| `pipeline:mutate:start` / `pipeline:mutate:end`   | pipeline flush                                 | `{ op:"pipeline", label:"mutate", count }`  |
| `dispose:auto`                                    | auto-dispose cleanup                           | `{ el }`                                    |
| `plugin:install` / `plugin:uninstall`             | plugin lifecycle                               | `{ plugin }`                                |
| `directive:*`                                     | directive lifecycle (compiler/directives emit) | meta object                                 |

All are “never-throw” emissions (listener errors are swallowed). 

---

## **6.2 Plugin Hook Methods (✅ Confirmed)**

| Hook name         | Args                     | Typical use                         |
| ----------------- | ------------------------ | ----------------------------------- |
| `install(domx)`   | `(domx)`                 | initialize plugin, attach listeners |
| `uninstall(domx)` | `(domx)`                 | teardown                            |
| `onUpdate`        | `(el)`                   | track updates, invalidations        |
| `beforeHtml`      | `(el, nextHtml)`         | sanitize, log unsafe injection      |
| `afterHtml`       | `(el)`                   | post-processing                     |
| `onEventBind`     | `(el, type)`             | detect duplicate binds              |
| `onDelegateBind`  | `(root, selector, type)` | delegation instrumentation          |

Hook exceptions are swallowed. If you want visibility, log explicitly. 

---

# **7. Inspecting DomX in Live Apps**

## **7.1 Inspect policies at runtime**

```js
import { domx } from "./domx.js";

console.log("scheduler policy", domx.policy);
console.log("pipeline policy", domx.pipeline);
console.log("autoDispose state", domx.autoDispose);
```

This is the “source of truth” for how DomX is currently scheduling and disposing. 

---

## **7.2 Inspect global bridge (`__DX__` / `__DOMX__`)**

DomX publishes:

* `globalThis.__DX__`
* `globalThis.__DOMX__` (alias)

Shape (✅ confirmed):

```js
{
  proto: DomX.prototype,
  wait: [],     // queued prototype extension fns, flushed once proto exists
  domx: domx    // namespace object
}
```

**Devtools-friendly usage:**

```js
const DX = globalThis.__DX__ || globalThis.__DOMX__;
console.log("DomX prototype", DX?.proto);
console.log("DomX namespace", DX?.domx);
```

This is especially useful when DomX is loaded via `<script>` or when other code wants to extend the prototype after load. 

---

# **8. Summary**

When debugging DomX, the workflow that wins most often is:

1. **Listen to `mutate:*`, `insert:*`, `remove:*`** to see whether DomX is doing anything at all.
2. **Trace pipeline events** if you suspect layout thrash or delayed writes.
3. **Enable auto-dispose** if nodes are removed outside DomX control.
4. **Use a plugin** to track `onUpdate`, `beforeHtml`, and event-binding.
5. **Inspect live state** via `domx.policy`, `domx.pipeline`, `domx.autoDispose`, and `__DX__`.

---

Reply: **“Begin Chapter 10”** to continue.

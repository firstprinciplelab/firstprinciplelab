# **Rawnode Reactive DomX — `resources/assets/js/reactive/libs/domx.js` Documentation**

## **CHAPTER 12 — FAQ**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. FAQ Overview**

This chapter answers the “I’m building something real” questions you’ll hit when DomX becomes the glue between your UI, your reactive state, and your DOM lifecycle.

You’ll find clarifications on:

* **Safety defaults** (text vs HTML)
* **Cleanup & disposal** (what gets cleaned, when, and why)
* **Reactive bindings** (what DomX expects from “signals”)
* **Scheduling & performance** (pipelines, time-slicing, large lists)
* **Plugins & instrumentation** (event bus vs plugin hooks)
* **SSR & environment constraints**

All answers below are **✅ Confirmed** by the module source code unless explicitly noted otherwise. 

---

# **2. Frequently Asked Questions**

## **Q1 — Is DomX basically jQuery?**

**✅ Confirmed:** DomX intentionally *resembles* jQuery ergonomics (chainable collections, `$()` selector helper), but it is **not** a jQuery clone.

Key differences you can rely on:

* **Safe-by-default HTML handling:** strings become **Text nodes** unless you opt into unsafe HTML. 
* **Reactive bindings built-in:** `.bindText()`, `.bindAttr()`, `.model()`, `.bindList()` integrate with `effect()` from `effect-shim.js`.
* **Cooperative scheduling:** large work can be time-sliced (`timeSlice`) and pipelined (`measure/mutate`).
* **Deterministic cleanup bucket:** event listeners + effect disposers are stored per element and can be disposed as a subtree. 

---

## **Q2 — When I pass a string to `.append()` / `.prepend()` / `.before()` / `.after()`, is it inserted as HTML?**

**✅ Confirmed:** No. **Strings are inserted as Text nodes by default.**
DomX converts insertion values through an internal `toNode()` helper:

* `"hello"` → `document.createTextNode("hello")`
* only if you pass `{ unsafe: true }` does it treat the string as HTML via a `<template>` and return a `DocumentFragment`. 

Example:

```js
import $ from "./domx.js";

$("#out").append("<b>not bold</b>");             // inserts literal text
$("#out").append("<b>bold</b>", { unsafe: true });// inserts HTML fragment
```

> Warning
> `{ unsafe: true }` is an explicit trust boundary. If the string includes user input, you must sanitize it yourself. 

---

## **Q3 — What’s the difference between `.html()`, `.htmlUnsafe()`, and `.bindHtml()`?**

**✅ Confirmed:** These are intentionally distinct.

### `.html(v, { unsafe })`

* If `unsafe !== true` (default): sets **`textContent`**, not `innerHTML`.
* If `unsafe === true`: sets **`innerHTML`** and triggers plugin hooks `beforeHtml/afterHtml`. 

### `.htmlUnsafe(v)`

* Convenience wrapper: `return this.html(v, { unsafe: true })`. 

### `.bindHtml(getter, { unsafe, sanitize })`

* Uses `effect()` to re-run on dependency changes.
* If `unsafe === true` and `sanitize` is provided, it runs `sanitize(next)` before writing.
* Always registers the effect disposer in DomX’s cleanup bucket via `keepCleanup(el, stop)`.

Example (safe default):

```js
import $ from "./domx.js";
import { signal } from "./effect-shim.js";

const msg = signal("<b>hi</b>");
$("#out").bindHtml(msg); // safe: writes textContent, shows "<b>hi</b>"
```

Example (unsafe + sanitize hook):

```js
import $ from "./domx.js";
import { signal } from "./effect-shim.js";

const html = signal("<b>Hello</b> <script>alert(1)</script>");

$("#out").bindHtml(
  html,
  {
    unsafe: true,
    sanitize: (s) => String(s).replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
  }
);
```

> Note
> DomX does **not** ship a sanitizer. It only provides the `sanitize()` hook point. 

---

## **Q4 — Do I need to call `.dispose()` manually?**

**✅ Confirmed:** Sometimes.

DomX maintains a **per-element cleanup registry** (stored in a `WeakMap`) for disposers like:

* event listener removers added by `.on()`, `.delegate()`, `.onClickOutside()`, `.onIntersect()`
* effect disposers added by `.bindText()`, `.bindAttr()`, `.model()`, `.bindList()`, `.bindHtml()`, etc.

Cleanup runs automatically when you use DomX APIs that replace/remove content, including:

* `.text(v)` (cleans descendants if replacing children)
* `.html(...)` (cleans descendants when overwriting children)
* `.empty()` (cleans descendants *and* root cleanups)
* `.remove()` (deep-disposes subtree then physically removes node)
* `.replaceWith()` (cleans descendants before replacement) 

You should call `.dispose()` manually when:

* a node is removed by **non-DomX code** (direct `removeChild`, `innerHTML=...` elsewhere, a third-party renderer, etc.)
* you want to preemptively stop reactive effects without removing the DOM node. 

---

## **Q5 — What’s the difference between `.dispose()`, `.remove()`, and auto-dispose?**

**✅ Confirmed:**

### `.dispose()`

* Runs cleanups for **the element + all descendants** (DomX “tree cleanups”).
* Does **not** remove nodes from the DOM. 

### `.remove()`

* Runs deep cleanup first (`runTreeCleanups(el)`), then `parentNode.removeChild(el)`. 

### Auto-dispose (`configureDomxAutoDispose`)

* Optional MutationObserver-based cleanup for nodes removed **outside** DomX APIs.
* It **defers** cleanup and **skips nodes that are still connected** (safe for moves/reinserts). 

Minimal usage:

```js
import { domx } from "./domx.js";

// Enable cleanup when nodes leave the DOM (best-effort, browser-only)
domx.configureAutoDispose({ enabled: true });
```

> Tip
> Auto-dispose is especially useful when another system (template morphing, SSR hydration replacement, etc.) removes nodes without calling DomX. 

---

## **Q6 — Why did my scheduler policy change “by itself” after startup?**

**✅ Confirmed:** DomX can auto-sync its scheduler with the directives layer.

On module load, DomX does a **dynamic import** of `./directives.js` and, if available, reads `getDirectiveSchedulerPolicy()`:

* If it returns `{ mode, budgetMs }`, DomX updates `POLICY.mode` and `POLICY.sliceMs = budgetMs | 0`
* Then it attempts to mirror that into `helpers.js` policy via `setHelpersPolicy(...)`

If you want DomX to “win” regardless of directives, call:

```js
import { configureDomxScheduler } from "./domx.js";

configureDomxScheduler({ mode: "raf", sliceMs: 10 });
```

> Note
> This update is best-effort and never throws; failures are swallowed. 

---

## **Q7 — What does DomX consider a “signal” for `.model()`?**

**✅ Confirmed:** `.model(sig, ...)` requires a **callable** value with a `.set` function:

```js
const isSig = sig && typeof sig === "function" && typeof sig.set === "function";
if (!isSig) return this;
```

So this works:

```js
import { signal } from "./effect-shim.js";
const name = signal("");

$("input").model(name);
```

And this does *not*:

```js
$("input").model({ value: "" }); // ignored (not a DomX signal)
```

DomX uses `effect()` from `effect-shim.js` to sync DOM → state and state → DOM, and stores all disposers in its cleanup bucket.

---

## **Q8 — Why does `.appendTo()` (and `.prependTo()`) clone nodes? Where do the “real” nodes end up?**

**✅ Confirmed:** When appending the same collection into **multiple targets**, DomX must clone to avoid moving the same node repeatedly.

Implementation behavior:

* For each target *except the last*, it appends **`cloneNode(true)`**
* For the **last** target, it appends the original node(s) (so the collection ends up “living” there). 

Example:

```js
const items = $(".item");      // 3 nodes
items.appendTo(["#a", "#b"]);  // clones go into #a, originals end up in #b
```

> Tip
> This mirrors jQuery’s behavior and avoids “only the last target gets the nodes” surprises. 

---

## **Q9 — How do I prevent layout thrash when I need to measure DOM then mutate DOM?**

**✅ Confirmed:** Use the **pipeline** API:

* `measure(fn)` queues layout reads
* `mutate(fn)` queues writes
* `flushDomxPipeline()` forces a flush (otherwise it auto-schedules)
* It always runs **measure queue first**, then mutate queue. 

Example:

```js
import { measure, mutate } from "./domx.js";

const box = document.querySelector("#box");

await measure(() => {
  // layout read
  return box.getBoundingClientRect().width;
}).then((w) => mutate(() => {
  // layout write
  box.style.width = (w + 20) + "px";
}));
```

Pipeline scheduling modes are configurable:

```js
import { configureDomxPipeline } from "./domx.js";

configureDomxPipeline({ mode: "raf", sliceMs: 7 });
```

> Note
> Each queued task returns a Promise that resolves with the task return value. 

---

## **Q10 — Does `.bindList()` diff efficiently? Can it handle huge lists?**

**✅ Confirmed:** `.bindList()` is a **keyed reconcile** with optional budgeted placement.

What it does:

* Tracks DOM nodes in a `Map` keyed by `keyOf(item, i)` (default: index).
* Mounts missing nodes with `render(item, i)`.
* Optionally calls `update(el, item, i, isMount)` when reusing/mounting.
* Removes stale nodes and runs `runTreeCleanups(node)` before removing. 

Large-list behavior:

* If `nextNodes.length >= 400`, it uses `timeSlice(...)` to place nodes under a time budget (cooperative scheduling).

Important gotcha:

* `reconcile(next)` is declared `async`, but the effect calls it without `await`.
* There is **no built-in cancellation** if the list changes again mid-reconcile.
  Practically, this means rapid updates to extremely large lists may cause redundant DOM work. 

> Tip
> For very large lists with rapid churn, prefer:
>
> * stable keys (`keyOf`)
> * batching upstream state changes (via `batch()` from `effect-shim.js`)
> * throttling list updates at the state level

---

## **Q11 — What’s the difference between the DomX event bus (`on/off/emit`) and the plugin hook system (`use(plugin)`) ?**

**✅ Confirmed:** They serve different audiences.

### Event bus: `on(event, handler)`

* Used for **phases** and **instrumentation**
* Handlers receive a payload object (shape depends on event)
* Bus never throws (handlers are try/catch wrapped). 

Common events you can listen to:

* `mutate:start` / `mutate:end`
* `remove:start` / `remove:end`
* `insert:start` / `insert:end` (emitted per inserted **Element** only)
* `pipeline:measure:start` / `pipeline:measure:end`
* `pipeline:mutate:start` / `pipeline:mutate:end`
* `plugin:install` / `plugin:uninstall`
* `dispose:auto` (auto-dispose ran on an element)
* `directive:*` lifecycle events via `directivePhase()` bridge 

### Plugin hooks: `use({ onUpdate(){...}, beforeHtml(){...} })`

* Used for **extending behavior** (transitions, instrumentation, custom side effects)
* DomX calls hook functions directly via internal `plug(name, ...args)`
* Known hook names used by the core:

  * `onUpdate(el)`
  * `beforeHtml(el, html)`
  * `afterHtml(el)`
  * `onEventBind(el, type)`
  * `onDelegateBind(root, selector, type)` 

A minimal plugin:

```js
import { use } from "./domx.js";

const uninstall = use({
  install(domx) {
    domx.myFlag = true; // extend namespace
  },
  onUpdate(el) {
    // called after certain updates (text/html/bindText/bindHtml...)
    // never throw: errors are swallowed
  }
});

// later:
uninstall();
```

---

## **Q12 — I used `.onClickOutside()` and removed the element immediately… why does the handler still run?**

**✅ Confirmed:** There’s a timing edge case.

Implementation detail:

* It schedules `document.addEventListener("click", fn)` inside `setTimeout(..., 0)`
* Cleanup removes the listener with `document.removeEventListener("click", fn)`
* But if cleanup runs **before the timeout fires**, the removal happens before the add — and the add still happens later. 

Practical implication:

* If you create + dispose the element in the same tick, a click-outside listener may survive.

Workarounds:

* Prefer not to mount/unmount the element within the same tick.
* Or manually guard inside the handler (e.g., check `el.isConnected`).

> Note
> This is not a correctness issue in typical UI lifecycles, but it’s worth knowing in tests or instant-toggle flows. 

---

## **Q13 — Can I use DomX on the server (SSR)?**

**✅ Confirmed (with nuance):**

* Importing DomX is generally safe because it guards many DOM operations behind `HAS_DOC`.
  For example, selector resolution returns `[]` when `document` is unavailable. 
* However, **mutation APIs are browser-only**, because internal helpers like `toNode()` directly call `document.createTextNode`, `document.createElement`, etc.

So:

* ✅ SSR-safe: importing the module, creating empty collections, calling `$()` in environments with no `document` (it returns an empty `DomX`).
* ⚠️ Not SSR-safe: calling `.append()`, `.htmlUnsafe()`, `.bindList()`, `.model()`, etc., without a DOM.

> Tip
> In SSR pipelines, use DomX in the browser during hydration/boot, not during server render. 

---

# **3. Chapter Summary**

* DomX is **safe-by-default** (strings → Text / Text nodes).
* Cleanup is a **first-class lifecycle** feature (manual `.dispose()`, automatic on DomX removals, optional MutationObserver auto-dispose).
* Reactive APIs assume an `effect()`-driven signal model (callable getter + `.set` for `.model()`).
* For performance, use the **pipeline** (`measure/mutate`) and cooperative scheduling (`batch()`, `bindList()` chunking).
* Instrumentation can use the **event bus**, while behavior extension uses **plugins** and the `domx` namespace.

---

Reply: **“Begin Chapter 13”** to continue.

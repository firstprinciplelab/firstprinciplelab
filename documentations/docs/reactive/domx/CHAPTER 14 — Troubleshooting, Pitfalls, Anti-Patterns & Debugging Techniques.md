# **RawNode Reactive — `domx.js` Documentation**

## **CHAPTER 14 — Troubleshooting, Pitfalls, Anti-Patterns & Debugging Techniques**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **14.1 Fast Triage Checklist (60 seconds)**

When something “does nothing” in DomX, it’s usually one of these:

1. **Your selection is empty**

   * Check `$(...).length` and `$(...).el`.
   * DomX is designed to **quietly no-op** on empty collections. ✅ Confirmed 

2. **You called DomX too early**

   * `$(fn)` is a “DOM ready callback” helper — it **returns an empty collection**, so it’s not chainable. ✅ Confirmed 

3. **You expected sync behavior from async tools**

   * `domx.measure()` / `domx.mutate()` return promises; you likely need `await`. ✅ Confirmed 

4. **Cleanup didn’t run because removal happened outside DomX**

   * If nodes are removed by something else, either:

     * call `.dispose()` / `.remove()` manually, **or**
     * enable auto-dispose via `configureDomxAutoDispose({ enabled: true })`. ✅ Confirmed 

5. **You used safe HTML (text) but expected real HTML**

   * `.html("<b>x</b>")` is *safe* by default → becomes **textContent**, not HTML.
   * Use `.htmlUnsafe(...)` or `.html(..., { unsafe:true })` for real HTML. ✅ Confirmed 

---

# **14.2 Why DomX Bugs Can Feel “Silent”**

DomX intentionally prefers **“never-throw” ergonomics** for framework-level stability:

## **14.2.1 Event bus handlers never throw**

If a bus listener throws, DomX swallows it (so UI updates aren’t broken by devtools/plugins). ✅ Confirmed 

```js
import { on } from "./domx.js";

on("mutate:start", () => {
  throw new Error("This will NOT crash DomX (it is swallowed).");
});
```

> **Tip**
> If you’re debugging a plugin/bus handler, **log errors inside your handler**:
>
> ```js
> on("mutate:start", (ctx) => {
>   try { /* ... */ } catch (e) { console.error(e, ctx); }
> });
> ```
>
> ✅ Confirmed 

## **14.2.2 Many APIs are “safe no-ops”**

Examples:

* `$(...)` returns `[]` when there’s no `document` (SSR / non-DOM environment). ✅ Confirmed 
* `$(fn)` schedules the callback and returns an **empty collection**. ✅ Confirmed 
* `measure(fn)` / `mutate(fn)` resolve `undefined` when `fn` isn’t a function. ✅ Confirmed 
* `model(sig)` returns `this` if `sig` isn’t a “signal-like” function with `.set`. ✅ Confirmed 

This is great for production stability, but it means debugging should start with **asserting inputs**.

---

# **14.3 Troubleshooting Matrix (Symptom → Cause → Fix)**

| Symptom                                                             | Likely Cause                                                                    | Fix                                                       |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `$(".x").addClass("y")` does nothing                                | Selection is empty (`.length === 0`)                                            | Verify selector + scope; log `$(".x").length`             |
| Code works in browser but not in SSR/tests                          | `document` is missing → selector helpers return `[]`                            | Guard client-only logic (or use JSDOM)                    |
| `$(fn).addClass(...)` does nothing                                  | `$(fn)` returns an empty collection                                             | Use `$(fn); fn => $(".x").addClass(...)`                  |
| `.html("<b>x</b>")` shows literal tags                              | Safe-by-default behavior (`textContent`)                                        | Use `.htmlUnsafe(...)` or `.html(...,{unsafe:true})`      |
| Memory leak after DOM replacement                                   | Nodes removed outside DomX (no cleanup)                                         | Call `.dispose()`/`.remove()`, or enable auto-dispose     |
| Memory leak after `.replaceWith(...)`                               | `.replaceWith()` does **not** run root cleanups                                 | Call `.dispose()` first or enable auto-dispose            |
| Transitions/plugin “insert” hooks don’t fire when appending strings | Strings/arrays become DocumentFragments; insert phase emits only for nodeType 1 | Append real Elements (or wrap + emit yourself)            |
| `domx.measure()` doesn’t run immediately                            | Pipeline is scheduled (microtask/raf/idle)                                      | `await domx.measure(...)` or `await domx.flushPipeline()` |
| Layout thrash / jank despite using pipeline                         | You still read layout outside `measure()` or write inside `measure()`           | Keep reads in `measure`, writes in `mutate`               |
| `bindText(sig)` throws or doesn’t update                            | `sig` is not callable / not reactive                                            | Ensure `sig` is a function (signal/getter)                |
| `model(sig)` does nothing                                           | `sig` is not `{function + .set}`                                                | Use a real signal function (from effect-shim/reactivity)  |
| `bindList()` reorders incorrectly                                   | Unstable keys (default key is index)                                            | Provide `opts.keyOf(item)` returning stable IDs           |
| `onIntersect()` fails in non-browser env                            | It references `window` & IntersectionObserver                                   | Guard `typeof window !== "undefined"`                     |

All causes/fixes above are grounded in DomX’s selection model, safe string handling, cleanup system, pipeline scheduling, and binding rules. ✅ Confirmed

---

# **14.4 Instrumentation: Your Debugging “Superpowers”**

DomX gives you two powerful debugging surfaces:

1. **The DomX event bus** (`on/off/emit`)
2. **The plugin hook surface** (`use(plugin)` → `plug("hookName", ...)` internally)

## **14.4.1 Debugging with the event bus (`on`)**

### Common high-signal events

DomX emits “phase” start/end events around major operations **only when listeners exist**, via `phase(...)`. ✅ Confirmed 

```js
import { on } from "./domx.js";

const off1 = on("mutate:start", (ctx) => console.debug("[DomX] mutate:start", ctx));
const off2 = on("mutate:end",   (ctx) => console.debug("[DomX] mutate:end", ctx));

const off3 = on("remove:start", (ctx) => console.debug("[DomX] remove:start", ctx));
const off4 = on("remove:end",   (ctx) => console.debug("[DomX] remove:end", ctx));

const off5 = on("htmlUnsafe:start", (ctx) => console.warn("[DomX] htmlUnsafe:start", ctx));
const off6 = on("htmlUnsafe:end",   (ctx) => console.warn("[DomX] htmlUnsafe:end", ctx));

// Later:
// off1(); off2(); off3(); off4(); off5(); off6();
```

What the `ctx` usually contains (depends on method):

* `op`: the operation label (e.g. `"attr"`, `"css"`, `"remove"`, `"replaceWith"`)
* `count`: number of elements in the collection being processed ✅ Confirmed

### Pipeline events (measure/mutate queues)

Pipeline flush emits:

* `pipeline:measure:start/end`
* `pipeline:mutate:start/end` ✅ Confirmed 

```js
import { on, domx } from "./domx.js";

on("pipeline:measure:start", (ctx) => console.debug("[pipeline] measure:start", ctx));
on("pipeline:measure:end",   (ctx) => console.debug("[pipeline] measure:end", ctx));
on("pipeline:mutate:start",  (ctx) => console.debug("[pipeline] mutate:start", ctx));
on("pipeline:mutate:end",    (ctx) => console.debug("[pipeline] mutate:end", ctx));

await domx.measure(() => document.body.getBoundingClientRect());
await domx.mutate(() => document.body.classList.add("x"));
```

### Insert events (useful for transitions)

DomX emits:

* `insert:start`
* `insert:end`

…but **only for nodes that are Elements (`nodeType === 1`)**. ✅ Confirmed

> **Warning**
> If you append **strings** or **arrays**, DomX often creates a **DocumentFragment** (nodeType 11), so `insert:*` **won’t fire** for the fragment’s children. ✅ Confirmed

### Auto-dispose events

When auto-dispose is enabled and a node is detected as removed, DomX can emit:

* `dispose:auto` ✅ Confirmed 

```js
import { configureDomxAutoDispose, on } from "./domx.js";

const ok = configureDomxAutoDispose({ enabled: true });
console.log("autoDispose enabled?", ok);

on("dispose:auto", ({ el }) => console.debug("[DomX] auto-disposed", el));
```

## **14.4.2 Debugging with plugin hooks (`use(plugin)`)**

Plugins can install hook methods that DomX calls at key moments via `plug(...)`. ✅ Confirmed

Known hook names invoked by DomX (✅ Confirmed by direct calls):

* `onUpdate(el)` — after many mutations/bindings
* `beforeHtml(el, html)` — right before `innerHTML = ...` (unsafe path)
* `afterHtml(el)` — right after unsafe HTML injection
* `onEventBind(el, type)` — after `.on(...)` binds DOM events
* `onDelegateBind(root, selector, type)` — after `.delegate(...)` binds delegated handler

### Drop-in diagnostic plugin

```js
import { use } from "./domx.js";

const uninstall = use({
  onUpdate(el) {
    console.debug("[DomX] update", el);
  },
  beforeHtml(el, html) {
    console.warn("[DomX] beforeHtml", el, html);
  },
  afterHtml(el) {
    console.warn("[DomX] afterHtml", el);
  },
  onEventBind(el, type) {
    console.debug("[DomX] on()", type, el);
  },
  onDelegateBind(root, selector, type) {
    console.debug("[DomX] delegate()", type, selector, root);
  },
});

// Later: uninstall();
```

> **Note**
> Plugin hook errors are swallowed (by design). If your plugin isn’t working, add explicit `try/catch` logging inside it. ✅ Confirmed

---

# **14.5 Cleanup & Leak Hunting**

DomX’s cleanup system is one of the biggest sources of “mystery bugs” — mostly because it’s intentionally automatic.

## **14.5.1 What is a “cleanup” in DomX?**

A cleanup is a disposer function registered per element (usually:

* an effect “stop” function,
* an event listener unbinder,
* an observer unsubscriber). ✅ Confirmed

They’re stored in a **WeakMap(Element → Set<fn>)**, so DomX can run them later. ✅ Confirmed 

## **14.5.2 When cleanups run automatically**

DomX runs cleanups:

* when you call `.dispose()` (root + descendants) ✅ Confirmed 
* when you call `.remove()` (dispose, then detach) ✅ Confirmed 
* when you call `.empty()` (descendants + root) ✅ Confirmed 
* when you overwrite content in `.text()` / `.html()` / `.bindHtml()` (descendants are cleaned first) ✅ Confirmed

## **14.5.3 The big gotcha: `.replaceWith()`**

`.replaceWith()` only cleans **descendants** (if any), not the element’s own cleanup bucket. ✅ Confirmed 

### Fix patterns

**Pattern A — dispose first**

```js
import $ from "./domx.js";

const $card = $("#card");
$card.dispose();
$card.replaceWith('<div id="card">New</div>', { unsafe: true });
```

**Pattern B — remove then insert**

```js
import $ from "./domx.js";

const $card = $("#card");
$card.remove(); // disposes + detaches
$("#list").append('<div id="card">New</div>', { unsafe: true });
```

**Pattern C — enable auto-dispose (recommended for complex apps)**

```js
import { configureDomxAutoDispose } from "./domx.js";

configureDomxAutoDispose({ enabled: true });
```

✅ Confirmed behaviors: `.dispose()`, `.remove()`, `.replaceWith()` descendant-only cleanup, auto-dispose feature.

---

# **14.6 Scheduling & Pipeline Debugging**

## **14.6.1 Pipeline tasks are not synchronous**

`measure(fn)` and `mutate(fn)` queue tasks and resolve a Promise when executed. ✅ Confirmed 

```js
import { domx } from "./domx.js";

const rect = await domx.measure(() => document.body.getBoundingClientRect());
await domx.mutate(() => document.body.classList.add("hydrated"));
await domx.flushPipeline(); // drains queued tasks (if any)
```

If you *don’t* await, you’ll often measure stale layout or miss writes in tests. ✅ Confirmed 

## **14.6.2 “My scheduler settings keep changing”**

DomX has an **auto-config path** that dynamically imports `directives.js` and, if available, reads `getDirectiveSchedulerPolicy()` and applies it to DomX/Helpers policy. ✅ Confirmed 

This can surprise you if:

* you call `configureDomxScheduler(...)` early, and
* directives loads right after and re-applies its own policy.

**Fix:** apply your final policy after everything is loaded (or configure directive policy in directives if that’s your source of truth). ✅ Confirmed (auto-config exists + writes POLICY).

## **14.6.3 Large lists & batches yield over time**

* `.bindList()` time-slices reordering for very large lists (≥ 400 nodes). ✅ Confirmed 
* `.batch(fn)` yields between elements using `timeSlice(...)`. ✅ Confirmed 

> **Tip**
> If your tests assert “final DOM state”, you may need to wait a tick (microtask/raf) when the operation is explicitly budgeted/yielding.

---

# **14.7 Reactive Binding Pitfalls (and how to debug them)**

## **14.7.1 `bindText()` / `bindHtml()` expect a getter**

They call your function inside an `effect(...)`. ✅ Confirmed 

If you pass something that isn’t callable, you’ll get a runtime error. DomX itself doesn’t catch inside the binding; error handling comes from the underlying reactivity system. ✅ Confirmed (effect execution + core error hook).

**Debug tip:** install a global reactive error handler (reactivity core supports `onError` handlers). ✅ Confirmed (core error handler exists). 

## **14.7.2 `model(sig)` does nothing unless `sig.set` exists**

DomX checks “signal-likeness” as:

* `typeof sig === "function" && typeof sig.set === "function"` ✅ Confirmed 

So if you pass a plain getter, it will silently return `this`.

**Debug pattern:**

```js
const sig = ctx.value;     // supposed to be signal
console.log(typeof sig, typeof sig?.set); // should be "function", "function"
```

## **14.7.3 `bindAttr()` has boolean semantics**

`bindAttr(name, sig)`:

* detects if `name in el` and that property is boolean,
* then syncs both property + attribute for correct DOM semantics. ✅ Confirmed 

If your attribute toggling feels “wrong”, check whether you actually meant a boolean property (`disabled`, `checked`, etc.) vs a string attribute.

---

# **14.8 Common Anti-Patterns (Avoid These)**

## **Anti-pattern A — Treating `.html()` like “unsafe innerHTML”**

`.html()` is safe by default (strings → textContent). ✅ Confirmed 

**Preferred:**

```js
$("#out").htmlUnsafe(serverHtml); // only if you trust it
```

> **Warning**
> `.htmlUnsafe()` can create XSS vulnerabilities if you inject untrusted strings.

## **Anti-pattern B — Relying on DOM removal outside DomX without auto-dispose**

If a third-party renderer removes nodes, your effects/listeners can keep running.

**Preferred:**

* enable auto-dispose in app bootstrap, and/or
* wrap external removals with `.dispose()` calls. ✅ Confirmed

## **Anti-pattern C — Using index as key in `bindList()` for reorderable data**

Default `keyOf` is `(_x, i) => i`. ✅ Confirmed 

If the array can reorder, index keys produce mismatches.

**Preferred:**

```js
$list.bindList(() => items(), {
  keyOf: (item) => item.id,     // stable
  render: (item) => {
    const el = document.createElement("div");
    el.textContent = item.title;
    return el;
  },
});
```

## **Anti-pattern D — Expecting `insert:*` events for string/array appends**

Insert phase emits only for Element nodes passed directly. ✅ Confirmed

If you need transitions, append an Element (or have your plugin detect fragments another way).

---

# **14.9 Summary (What to remember)**

* DomX prefers **safe no-ops** and **never-throw** behavior → debugging starts with validating inputs. ✅ Confirmed
* Use the **event bus** for phase-level tracing (`mutate:*`, `pipeline:*`, `insert:*`, `dispose:auto`). ✅ Confirmed
* Use **plugin hooks** (`onUpdate`, `beforeHtml`, `afterHtml`, etc.) for deep instrumentation. ✅ Confirmed
* Cleanup bugs often come from **removal outside DomX** or the `.replaceWith()` gotcha — solve with `.dispose()/.remove()` or auto-dispose. ✅ Confirmed
* Pipeline is async: **await** `measure/mutate` when correctness matters. ✅ Confirmed 

---

Reply: **“Begin Chapter 15”** to continue.

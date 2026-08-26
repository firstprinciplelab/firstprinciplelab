# **RawNode Reactive — bindings.js Documentation**

## **CHAPTER 13 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Glossary (Module-Specific Terms)**

This appendix defines terms exactly as they are used by `resources/assets/js/reactive/libs/bindings.js`. ✅ Confirmed by source. 

### **Binding**

A reactive connection between a **source** (signal/getter/value) and a DOM **target** (element + key), created through `bind()` or a shorthand like `text()`, `attr()`, `classMap()`, etc. ✅ Confirmed by exports and routing behavior. 

### **Source**

The value you bind from. In this module it can be either:

* a **getter function** `() => any`, or
* a **raw value** (wrapped into a getter internally)

This wrapping is done via `toGetter()`. ✅ Confirmed. 

### **Getter**

A function `() => value` used by the reactive system (`rxEffect`) to track dependencies and re-run when they change. ✅ Confirmed (used everywhere via `toGetter()` and `rxEffect`). 

### **Disposer**

A function `() => void` returned by most binding APIs to stop the underlying reactive effect (and therefore stop future DOM updates). ✅ Confirmed by `mountReactive()` return shape. 

### **Logical key**

The canonical string key used for plugin reporting and internal routing (examples: `"textContent"`, `"attr:href"`, `"prop:value"`, `"class"`). ✅ Confirmed by how `mountReactive()` is called and how `bind()` routes. 

### **Lane / Priority**

A hint that affects when DOM work runs:

* **high** → lane 0
* **normal** → lane 1
* **low** → lane 2

This module keeps separate FIFO queues per lane and drains them in order within each time slice. ✅ Confirmed. 

### **Slice / Time slicing**

Bindings never apply DOM writes immediately inside the reactive effect. Instead, the effect schedules a DOM “unit of work” into a cooperative queue that runs in **slices** (budgeted chunks of time). ✅ Confirmed by `schedule()` + `runSlice()` and the “Perf notes” header comment. 

### **Scheduler mode**

How the next slice is scheduled:

* `"microtask"` via `queueMicrotask`/Promise
* `"raf"` via `requestAnimationFrame`
* `"idle"` via `requestIdleCallback` (only if supported)

✅ Confirmed by `tick()` and `setBindingScheduler()`. 

### **Local binder registry**

A per-module registry that lets you override/extend `bind()` routing based on `key`. “Last registered wins.” ✅ Confirmed. 

---

# **2. Binding Key Grammar Index (What `bind()` Understands)**

`bind(el, key, source, opts?)` is a router: it interprets `key` and forwards to the best built-in binder (or a registered override). ✅ Confirmed. 

## **2.1 Key forms**

| Key form                          | Meaning                                                       | Routes to                 |   |
| --------------------------------- | ------------------------------------------------------------- | ------------------------- | - |
| `"text"` / `"textContent"`        | Set `el.textContent`                                          | `text()` ✅                |   |
| `"class"` / `"className"`         | Diff classes                                                  | `classMap()` ✅            |   |
| `"style"`                         | Diff styles                                                   | `styleMap()` ✅            |   |
| `"attr:<name>"`                   | Attribute binding with boolean/nullish removal                | `attr(el, name, …)` ✅     |   |
| `"prop:<name>"`                   | Property binding (`value`, `checked`, etc.)                   | `prop(el, name, …)` ✅     |   |
| `"dataset.<key>"`                 | Single dataset key binding                                    | Inline dataset setter ✅   |   |
| `"aria.<key>"` or `"aria-<name>"` | ARIA attribute binding via `attr()`                           | `attr(el, "aria-…", …)` ✅ |   |
| Any other string                  | Prefer property assign if possible, else set/remove attribute | Default binder ✅          |   |

> Note
> **ARIA semantics differ by path.**
>
> * The `aria()` *map helper* normalizes booleans to `"true"`/`"false"` strings. ✅
> * The `attr()` binder removes the attribute entirely when `v === false`. ✅
>   If you need `"false"` explicitly, prefer `aria()` over `attr("aria-*")`.

## **2.2 Local binder override precedence**

Resolution order inside `bind()` is:

1. **Local binder override** via `registerBinder()` (last registered wins) ✅
2. Built-in “routing shorthands” (`text`, `class`, `style`, `attr:*`, `prop:*`, etc.) ✅
3. Default fallback: property assign if possible else attribute ✅

---

# **3. Bindings Plugin Hooks (Hook Names + Payload Shapes)**

Bindings expose an internal plugin system **local to this module** (not the same plugin bus as the reactivity core). Plugins are stored in a `Set`, and hook calls are wrapped so plugins **never throw into production code**. ✅ Confirmed. 

## **3.1 Hook names**

A plugin is any object that may implement:

* `onBindCreate(payload?)`
* `onBindUpdate(payload?)`
* `onBindError(payload?)`
* `onIdle(payload?)`

✅ Confirmed by `useBindingsPlugin()` JSDoc and dispatch behavior. 

## **3.2 Hook payload reference**

| Hook           | When it runs                                      | Payload                                 |
| -------------- | ------------------------------------------------- | --------------------------------------- |
| `onBindCreate` | When a reactive binding is mounted                | `{ el, key }` ✅                         |
| `onBindUpdate` | After a scheduled DOM apply runs successfully     | `{ el, key, next, prev, durationMs }` ✅ |
| `onBindError`  | If `apply()` throws inside the scheduled DOM task | **`err` only** ✅ (see note below)       |
| `onIdle`       | When all lanes are empty after a slice            | `{ ts }` (epoch ms) ✅                   |

### **Important quirk: `onBindError` receives only the error**

Inside `mountReactive()`, `onBindError` is called with extra arguments `{ el, key }`, **but `_plugCall` only forwards one payload argument**. That means plugins will only receive the error object in this version. ✅ Confirmed by code shape. 

## **3.3 Minimal instrumentation plugin (copy/paste)**

```js
import { useBindingsPlugin } from "./bindings.js";

const uninstall = useBindingsPlugin({
  onBindCreate({ el, key }) {
    console.debug("[bindings] create:", key, el);
  },
  onBindUpdate({ key, durationMs, next, prev }) {
    console.debug("[bindings] update:", key, { durationMs, prev, next });
  },
  onBindError(err) {
    console.error("[bindings] error:", err);
  },
  onIdle({ ts }) {
    console.debug("[bindings] idle:", new Date(ts).toISOString());
  },
});

// later:
// uninstall();
```

---

# **4. Scheduler Appendix (Modes, Defaults, Lane Model, State Snapshot)**

Bindings have their own cooperative scheduler (separate from the reactivity core scheduler), designed to keep DOM writes non-blocking and grouped. ✅ Confirmed. 

## **4.1 Defaults (and where they come from)**

Bindings initialize `SCHED` using `getDirectiveSchedulerPolicy()` to mirror directive scheduling defaults:

* `mode`: defaults to directive policy mode or `"microtask"`
* `sliceMs`: defaults to directive policy budget (integer) or `7`
* `defaultPriority`: `"normal"`

✅ Confirmed in initialization IIFE. 

## **4.2 Lane model**

Internally:

* Lane constants: `L_HIGH = 0`, `L_NORMAL = 1`, `L_LOW = 2`
* Queue: `Q = [[], [], []]` (FIFO array per lane)
* Drain order each slice: high → normal → low

✅ Confirmed. 

## **4.3 Scheduler modes**

`tick()` chooses:

* `"raf"` → schedule next slice with `requestAnimationFrame`
* `"idle"` → schedule with `requestIdleCallback` **only if available**
* else → schedule with microtask (`queueMicrotask` / Promise fallback)

✅ Confirmed. 

## **4.4 What `durationMs` really measures**

`mountReactive()` captures `t0` *before* reading `next = get()`, and computes `durationMs = now() - t0` *after* the scheduled DOM task runs. This duration therefore includes:

* reactive read time
* scheduling latency (time waiting in the queue)
* apply time

✅ Confirmed by `t0` placement and `dt` calculation. 

## **4.5 State shape snapshot (internal; not exported)**

> Note
> This is an internal model snapshot for debugging mental models. The module does **not** export these structures directly.

```js
// lanes
const L_HIGH = 0, L_NORMAL = 1, L_LOW = 2;

// per-lane FIFO work queues
const Q = [
  /* 0 high   */ [],
  /* 1 normal */ [],
  /* 2 low    */ [],
];

// scheduler state
let scheduled = false;

let SCHED = {
  mode: "microtask" | "raf" | "idle",
  sliceMs: number,              // default: 7 (or directives budget)
  defaultPriority: "high" | "normal" | "low",
};
```

✅ Confirmed by declarations and init. 

---

# **5. Local Binder Registry Appendix**

`registerBinder(matcher, binderFn)` lets you add/override how a specific `bind(el, key, …)` key is handled.

✅ Confirmed. 

## **5.1 Matcher types**

A matcher can be:

* `string` → exact key match
* `RegExp` → `test(key)`
* `(key) => boolean` → custom predicate

✅ Confirmed by matcher evaluation in `findLocalBinder()`. 

## **5.2 Resolution rule**

* **Last registered wins** (the search loops backward from the end of the registry). ✅ Confirmed. 

## **5.3 Binder function signature (contract)**

A binder function is expected to look like:

```js
(el, key, get, opts) => disposer
```

Where:

* `get` is always a getter function (bindings call `toGetter` before dispatch)
* `disposer` is a function `() => void`

✅ Confirmed by how `bind()` calls the local binder. 

## **5.4 Built-in registrations shipped by this module**

At module load, it registers built-ins into the local registry:

* `^prop:(value|checked|disabled)$` → routes to `prop()`
* `"text"` and `"textContent"` → routes to `text()`
* `"class"` → routes to `classMap()`
* `"style"` → routes to `styleMap()`

✅ Confirmed. 

---

# **6. Known Quirks (Confirmed by Source)**

These are “sharp edges” you might care about when debugging. All items below are **code-truth** for this specific file.

## **6.1 `<select multiple>` array handling in `prop("value")` is unreachable**

In `prop(el, name, …)`:

1. It has an early `if (name === "value") { … return; }`
2. Immediately after, it contains another condition `if (name === "value" && node instanceof HTMLSelectElement && node.multiple … && Array.isArray(v)) { … }`

Because of the earlier `return`, the `<select multiple>` branch cannot execute in this version. ✅ Confirmed. 

> Tip
> If you need array-to-`<select multiple>` semantics today, implement a local override:
> `registerBinder("prop:value", (el, key, get, opts) => { ... })` and handle `HTMLSelectElement` explicitly (see Chapter 7 recipes, or implement it as a custom binder using the registry rules in §5).

## **6.2 `attr("aria-*")` removes attributes on `false`**

`attr()` removes the attribute when `v === false`, even for ARIA attributes; it only special-cases `true` to become `""` for non-ARIA names. ✅ Confirmed. 

If you need ARIA’s `"false"` string, prefer `aria({ expanded: false })` instead. ✅ Confirmed by `aria()` normalization. 

---

# **7. “Events Emitted” Reference**

## **7.1 DOM events**

✅ Confirmed: **This module does not emit DOM `CustomEvent`s or call `dispatchEvent()` within `bindings.js`.** Its observability surface is the bindings-local plugin hook system described in §3. 

## **7.2 Plugin “events” (hook calls)**

Treat these as “events” for tooling/instrumentation:

* `onBindCreate`
* `onBindUpdate`
* `onBindError`
* `onIdle`

✅ Confirmed. 

---

# **8. Global Bridge (UMD/IIFE Attachment) Reference**

Even though `bindings.js` is an ES module (it contains ESM imports), it also attaches a global namespace once executed:

* Global name: `rawnodeReactiveBindings`
* Behavior: idempotent (does nothing if already present)
* Contains the exported APIs

✅ Confirmed by the bottom IIFE. 

## **8.1 Global API surface snapshot**

```js
globalThis.rawnodeReactiveBindings = {
  bind,
  classMap,
  styleMap,
  text,
  attr,
  prop,
  dataset,
  aria,
  registerBinder,
  setBindingScheduler,
  useBindingsPlugin,
  postMeasure,
};
```

✅ Confirmed (names match exactly). 

## **8.2 Minimal “no bundler” usage pattern**

```html
<div id="out"></div>

<script type="module">
  import { signal } from "./effect-shim.js";
  import "./bindings.js"; // populates globalThis.rawnodeReactiveBindings

  const { bind } = globalThis.rawnodeReactiveBindings;

  const count = signal(0);
  setInterval(() => count.set((n) => n + 1), 1000);

  bind(document.getElementById("out"), "text", count);
</script>
```

> Note
> The global bridge exists **after the module runs**. Because the file uses ESM imports, load it as a module (`type="module"`) or import it from another module. ✅ Confirmed by the presence of ESM `import` statements in-file. 

---

# **9. Appendix Summary**

In `bindings.js`, the “reference surfaces” you’ll reach for most often in real applications are:

* **Key grammar** for `bind()` routing (text/class/style/attr/prop/dataset/aria) ✅
* **Plugin hooks** for instrumentation (`onBindCreate`, `onBindUpdate`, `onBindError`, `onIdle`) ✅
* **Scheduler control** via `setBindingScheduler({ mode, sliceMs, defaultPriority })` ✅
* **Registry overrides** via `registerBinder()` (last registered wins) ✅

---

## **CHAPTER 13 COMPLETE**

Reply: **“Begin Chapter 14”** to continue.

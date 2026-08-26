# **RawNode Reactive — `domx.js` Documentation**

## **CHAPTER 6 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Configuration Philosophy (What You Can Tune, and Why)**

DomX is intentionally **safe and productive with zero configuration**, but it still exposes a small set of **high-impact knobs** for the things that actually matter at scale:

* **Scheduling policy** (how DomX time-slices cooperative work)
* **Auto-dispose policy** (how cleanups run when DOM nodes are removed outside DomX)
* **Measure/Mutate pipeline policy** (how DomX batches layout reads and DOM writes to prevent layout thrash)
* A handful of **per-call options** that control:

  * safe vs unsafe HTML insertion
  * node cloning behavior
  * parsing/formatting for two-way bindings
  * keyed list rendering and update hooks

> Note
> DomX treats “configuration” as a runtime concern (no build step), so everything here can be set **dynamically** based on environment (dev/prod, low-power devices, etc.). 

---

# **2. Global Scheduling Policy (`domx.policy`)**

## **2.1 What this policy controls**

DomX has a global scheduler policy object:

* `domx.policy` → `{ mode, sliceMs }`

This policy is used directly by:

* `DomX.prototype.batch(fn)` — cooperatively processes a collection with `timeSlice()` under `{ sliceMs, mode }` 
* A few internal “budgeted” paths also consult the shared helpers policy (see below), which DomX tries to keep aligned

### The policy’s goal

Keep your UI responsive by chunking long loops into time slices, yielding between slices using:

* microtasks (`queueMicrotask` / `Promise.then`)
* `requestAnimationFrame`
* `requestIdleCallback`

Depending on `mode`.

---

## **2.2 Auto-configuration: directives → DomX scheduler alignment**

On module load, DomX does a best-effort dynamic import of `./directives.js` and checks for `getDirectiveSchedulerPolicy()`. If found, it reads:

* `dp.mode`
* `dp.budgetMs`

…and then updates:

* `POLICY.mode = dp.mode`
* `POLICY.sliceMs = dp.budgetMs | 0`
* and *tries* to push the same policy into `helpers.js` via `setHelpersPolicy({ mode, sliceMs })`

✅ **Confirmed**: this is a **one-time** alignment on import. DomX stores the getter, but does not subscribe to future changes. 

> Tip
> If you need all subsystems aligned (directives, helpers, DomX), set the directives policy first (via `directives.js`), then call `configureDomxScheduler()` to ensure helpers + DomX reflect your final desired values. DomX does not “push back” into directives.

---

## **2.3 `configureDomxScheduler()`**

### **Signature**

```js
configureDomxScheduler({ mode, sliceMs } = {}) => void
```

✅ **Confirmed** accepted modes:

* `"microtask"`
* `"raf"`
* `"idle"`

✅ **Confirmed** behavior:

* Updates `POLICY.mode` if valid
* Updates `POLICY.sliceMs` if `sliceMs` is a positive number (stored as integer via `| 0`)
* Best-effort calls `setHelpersPolicy({ mode, sliceMs })` inside a `try { ... } catch {}` (never throws out)

### **Options**

| Option    | Type                             |                           Default | Meaning                                               | Notes                                                                                                                |
| --------- | -------------------------------- | --------------------------------: | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `mode`    | `"microtask" \| "raf" \| "idle"` | `"microtask"` (or helpers policy) | Yielding strategy used by DomX’s cooperative work     | `"idle"` becomes “best effort” if `requestIdleCallback` is unavailable in the underlying helper yield implementation |
| `sliceMs` | `number`                         |           `7` (or helpers policy) | Target max milliseconds per slice of cooperative work | Stored as integer via `sliceMs \| 0`                                                                                 |

Defaults are derived from `helpers.js` if available (`getHelpersPolicy()`), otherwise fall back to `"microtask"` + `7`.

---

## **2.4 Recommended scheduler presets**

These are “recipes”, but narrowly scoped to configuration (full patterns arrive in Chapter 7).

### **Preset A — Default (balanced)**

Good for most apps.

```js
import { configureDomxScheduler } from "./domx.js";

configureDomxScheduler({ mode: "microtask", sliceMs: 7 });
```

### **Preset B — “UI-friendly” (frame-based)**

Use when you do frequent medium work and want to “sync” yields to paint.

```js
configureDomxScheduler({ mode: "raf", sliceMs: 7 });
```

### **Preset C — “Background work” (idle-first)**

Use for large lists / non-critical work that can run when the browser is idle.

```js
configureDomxScheduler({ mode: "idle", sliceMs: 10 });
```

> Warning
> `idle` is best-effort. If the environment doesn’t support `requestIdleCallback`, the helper yield logic degrades toward microtask yielding. Your code still works, but the scheduling characteristics change. 

---

## **2.5 Gotchas and edge cases**

### **Gotcha: `configureDomxScheduler()` is not the pipeline scheduler**

DomX has **two separate schedulers**:

* `configureDomxScheduler()` → cooperative time slicing used by `DomX.batch()` and some helper-aligned budgeting 
* `configureDomxPipeline()` → controls the measure/mutate queue flush scheduling 

They are intentionally independent.

### **Gotcha: directives may overwrite policy shortly after import**

Because DomX does a dynamic import of `directives.js`, there’s a microtask-ish “later” moment when it can read directive policy and apply it.

In practice, defaults match (microtask/7), but if another part of your app modifies directive policy very early, DomX may align to that after it loads.

---

# **3. Auto-Dispose Configuration (`domx.autoDispose`)**

## **3.1 What auto-dispose is and why you want it**

DomX tracks per-element cleanup functions in an internal `WeakMap` (effects disposers, event unbinders, IntersectionObserver unobserve hooks, etc.). 

DomX will run cleanups automatically when you use DomX removal APIs like:

* `.empty()`, `.remove()`, `.replaceWith()`, `.html()`, `.text()` (when replacing descendants) 

…but real apps frequently remove nodes **outside DomX**:

* `el.remove()`
* a template/morph system that swaps DOM
* `innerHTML = ...` somewhere else
* third-party widgets

**Auto-dispose** fills that gap:

* It attaches a `MutationObserver`
* When nodes are removed from a configured root, DomX schedules cleanup for those nodes
* It defers cleanup and checks `isConnected` to avoid breaking “moves” (remove + reinsert) 

✅ **Confirmed**: this is **opt-in** (`enabled: true`). 

---

## **3.2 `configureDomxAutoDispose()`**

### **Signature**

```js
configureDomxAutoDispose({ enabled, root, subtree } = {}) => boolean
```

### **Return value**

* `false` if auto-dispose cannot run (no `document` or no `MutationObserver`), or if it wasn’t enabled
* `true` if it successfully enabled or disabled (best-effort observer setup) 

### **Options**

| Option    | Type      |                    Default | Meaning                                               | Notes                                                                           |
| --------- | --------- | -------------------------: | ----------------------------------------------------- | ------------------------------------------------------------------------------- |
| `enabled` | `boolean` |                    `false` | Turns the MutationObserver auto-dispose system on/off | `enabled: false` forces full shutdown and clears pending queue                  |
| `root`    | `Element` | `document.documentElement` | Root element observed for removals                    | Must be `nodeType === 1` to be used                                             |
| `subtree` | `boolean` |                     `true` | Whether to observe the full subtree under `root`      | Can be set even before enabling; if not enabled, function still returns `false` |

✅ **Confirmed** internal state lives at `domx.autoDispose`:

```js
{
  enabled: boolean,
  observer: MutationObserver | null,
  root: Element | null,
  pending: Set<Node>,
  scheduled: boolean,
  running: boolean,
  subtree: boolean
}
```



> Note
> `domx.autoDispose` is exposed for inspection and tooling. There is no immutability guarantee—treat it as read-only except through `configureDomxAutoDispose()`. 

---

## **3.3 Enable / Disable examples**

### **Enable globally for your app**

```js
import { configureDomxAutoDispose } from "./domx.js";

// Observe <html> subtree (default)
configureDomxAutoDispose({ enabled: true });
```

### **Enable with a custom root (e.g. SPA outlet only)**

```js
import { configureDomxAutoDispose } from "./domx.js";

const outlet = document.querySelector("#app");
configureDomxAutoDispose({ enabled: true, root: outlet, subtree: true });
```

### **Disable and fully reset internal state**

```js
import { configureDomxAutoDispose } from "./domx.js";

configureDomxAutoDispose({ enabled: false });
```

✅ **Confirmed**: disabling disconnects the observer, clears `pending`, and resets scheduling flags. 

---

## **3.4 What exactly gets cleaned up (and when)**

When nodes are removed from the observed tree:

1. DomX enqueues removed nodes if they are:

   * `nodeType === 1` (Element)
   * or `nodeType === 11` (DocumentFragment) 
2. It schedules a microtask flush (via `queueMicrotask` or `Promise.then`) 
3. During flush:

   * If an Element is now connected again (`isConnected` / `documentElement.contains` fallback), it is skipped (safe for moves) 
   * Otherwise DomX runs:

     * cleanup for descendants
     * cleanup for the element itself 
4. For large batches (≥ 64 nodes), flush uses `timeSlice()` to avoid long tasks, using the helpers policy if available.

### **Event emitted**

If listeners exist, auto-dispose emits:

* `"dispose:auto"` with payload `{ el }` for each disposed element 

This is primarily for plugins/devtools instrumentation.

---

## **3.5 When NOT to enable auto-dispose**

Auto-dispose is extremely useful, but it comes with a tradeoff: a global `MutationObserver` over a large subtree can incur overhead on very mutation-heavy pages.

Avoid enabling it if:

* your app *never* removes nodes outside DomX APIs
* you already have a higher-level system that reliably calls `.dispose()` on teardown
* you observe an enormous subtree with extremely frequent DOM churn and you cannot afford additional observer overhead

> Tip
> A common compromise is to observe only your “app root” (SPA outlet), not the whole document. 

---

# **4. Measure/Mutate Pipeline Configuration (`domx.pipeline`)**

## **4.1 What the pipeline is**

DomX includes a “FastDOM-like” pipeline:

* `domx.measure(fn)` queues layout **reads**
* `domx.mutate(fn)` queues DOM **writes**
* flushing runs all reads first, then writes, which helps prevent layout thrashing 

This pipeline is separate from the cooperative scheduler used by `DomX.batch()`. 

---

## **4.2 `configureDomxPipeline()`**

### **Signature**

```js
configureDomxPipeline({ mode, sliceMs } = {}) => void
```

### **Options**

| Option    | Type                             |                                 Default | Meaning                                          | Notes                                                                                                   |
| --------- | -------------------------------- | --------------------------------------: | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `mode`    | `"microtask" \| "raf" \| "idle"` | `"raf"` if available else `"microtask"` | How pipeline flush is scheduled                  | `"idle"` uses `requestIdleCallback` only if present; otherwise flush falls back to microtask scheduling |
| `sliceMs` | `number`                         |                                     `7` | Slice size used when running *large* task queues | Only affects the “budgeted path” (≥ 32 tasks in a queue)                                                |

✅ **Confirmed**: defaults are determined by feature detection (`requestAnimationFrame`). 

---

## **4.3 How scheduling works (important details)**

### **Flush is automatically scheduled**

Any call to `measure()` or `mutate()` pushes a task and schedules a flush (if not already scheduled). 

### **Flush always runs reads before writes**

On flush:

1. Copy current `MEASURE_Q` and `MUTATE_Q` into local arrays
2. Run all measure tasks
3. Run all mutate tasks 

✅ **Confirmed**: tasks queued during flush are left for the next tick (because the current arrays were spliced). 

### **Small vs large queues**

* If a queue has `< 32` tasks, tasks run synchronously in a tight loop (fast path) 
* If `>= 32`, tasks are processed with `timeSlice()` under `{ sliceMs, mode }` and emit pipeline phase events (if listeners exist)

> Warning
> The fast path is intentionally fast. If you put expensive work inside a single `measure(() => heavy())`, that single task can still block. For best results, keep tasks small and numerous rather than one giant function. 

---

## **4.4 Example: tune pipeline for test environments**

In tests (or deterministic environments), you may prefer microtasks:

```js
import { configureDomxPipeline, flushDomxPipeline, measure, mutate } from "./domx.js";

configureDomxPipeline({ mode: "microtask", sliceMs: 7 });

await measure(() => document.body.getBoundingClientRect());
await mutate(() => document.body.setAttribute("data-test", "1"));

// Ensure queues fully drained
await flushDomxPipeline();
```

✅ **Confirmed**: `flushDomxPipeline()` is `async` and safe to `await`. If a flush is already running, it returns early (no-op). 

---

# **5. Per-Call Options Deep Dive**

DomX stays tiny by keeping per-method options minimal and composable. The most important options are “safety switches” and “binding transforms.”

---

## **5.1 Safe vs Unsafe HTML**

### `DomX.prototype.html(v, { unsafe = false } = {})`

* **Default** (`unsafe: false`): strings become **textContent** (safe) 
* **Unsafe** (`unsafe: true`): strings become **innerHTML** (raw HTML injection) and plugin hooks fire 

| Option   | Type      | Default | Meaning                                               | Notes                                                            |
| -------- | --------- | ------: | ----------------------------------------------------- | ---------------------------------------------------------------- |
| `unsafe` | `boolean` | `false` | If true, set `innerHTML`; otherwise set `textContent` | Unsafe path also calls plugin hooks `beforeHtml` and `afterHtml` |

✅ **Confirmed**: calling `.htmlUnsafe(v)` is equivalent to `.html(v, { unsafe: true })`. 

> Warning
> `unsafe: true` does not sanitize. If you inject user-controlled input, you can create XSS vulnerabilities. If you must insert HTML, sanitize it yourself or use `bindHtml(..., { sanitize })`. 

---

### `DomX.prototype.bindHtml(getter, { unsafe = false, sanitize } = {})`

`bindHtml()` runs a reactive effect and updates DOM whenever `getter()` changes.

| Option     | Type                 |     Default | Meaning                         | Notes                            |
| ---------- | -------------------- | ----------: | ------------------------------- | -------------------------------- |
| `unsafe`   | `boolean`            |     `false` | Unsafe path sets `innerHTML`    | Safe path sets `textContent`     |
| `sanitize` | `(value:any) => any` | `undefined` | Transform HTML before injection | Only applied when `unsafe: true` |

Example (safe default):

```js
import $ from "./domx.js";
import { signal } from "./effect-shim.js";

const name = signal("World");

$("#target").bindHtml(() => `Hello, ${name()}!`);
// This becomes textContent (safe)
```

Example (unsafe + sanitize hook):

```js
import $ from "./domx.js";
import { signal } from "./effect-shim.js";

const raw = signal("<b>Hello</b>");

// Minimal “sanitize” example (you should use a real sanitizer for untrusted HTML)
const sanitize = (html) => String(html).replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "");

$("#target").bindHtml(() => raw(), { unsafe: true, sanitize });
```

✅ **Confirmed**: DomX registers the effect disposer into its cleanup bucket, so `.dispose()` and auto-dispose can stop it.

---

## **5.2 Insert options for `.append()` / `.prepend()` / `.before()` / `.after()` / `.replaceWith()`**

All of these accept `(x, opts)` and internally normalize `x` via `toNode(x, opts)`.

### Insert Options

| Option   | Type      | Default | Meaning                                                                  | Notes                                                                   |
| -------- | --------- | ------: | ------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| `unsafe` | `boolean` | `false` | If `x` is a string: unsafe inserts parsed HTML; safe inserts a Text node | Unsafe uses a `<template>` and returns its `content` (DocumentFragment) |
| `clone`  | `boolean` | `false` | If `x` is a Node: clone it before inserting                              | Useful when reusing a node in multiple places                           |

✅ **Confirmed** type behavior:

* `null/undefined` → empty Text node
* DomX wrapper → unwrapped (`x.el`)
* Node → inserted as-is (or cloned)
* Array → becomes a `DocumentFragment` with each item converted recursively
* String → Text node unless `unsafe: true`, in which case parsed HTML fragment 

### Example: safe insertion

```js
import $ from "./domx.js";

$("#log").append("<b>Not HTML</b>"); // inserted as Text node
```

### Example: explicit unsafe HTML insertion

```js
import $ from "./domx.js";

$("#log").append("<b>HTML</b>", { unsafe: true });
```

### Example: clone an existing node for reuse

```js
import $ from "./domx.js";

const badge = document.createElement("span");
badge.textContent = "NEW";

$(".card").append(badge, { clone: true }); // each card gets a clone
```

---

## **5.3 Two-way binding transforms: `.model(sig, { parse, format })`**

`.model()` requires a “signal-like” function with `.set`:

```js
sig(): any
sig.set(next): void
```

✅ **Confirmed**: if the passed value does not match that shape, `.model()` becomes a no-op and returns `this`.

### Options

| Option   | Type                             |     Default | Meaning                           | Notes                        |
| -------- | -------------------------------- | ----------: | --------------------------------- | ---------------------------- |
| `parse`  | `(value:any, el:Element) => any` | `undefined` | Converts DOM input → signal value | Runs on input/change updates |
| `format` | `(value:any, el:Element) => any` | `undefined` | Converts signal value → DOM value | Runs inside reactive effect  |

Example: numeric parsing

```js
import $ from "./domx.js";
import { signal } from "./effect-shim.js";

const age = signal(18);

$("#age").model(age, {
  parse: (v) => Number(v),
  format: (v) => (v == null ? "" : String(v)),
});
```

✅ **Confirmed** built-in input-type semantics (before parse/format):

* checkbox → `checked` boolean
* radio → `value` when checked, otherwise no write-back
* multi-select → array of selected option values
* other inputs → `value` string 

---

## **5.4 Cooperative list binding: `.bindList(getter, opts)`**

This is DomX’s “render a list without freezing the UI” primitive.

It supports:

* keyed reconciliation (`keyOf`)
* mount vs update hooks (`update(el, item, i, isMount)`)
* an optional “empty state” placeholder node (`empty()`)

### Options

| Option   | Type                                                     |                      Default | Meaning                                               | Notes                                                                                                 |
| -------- | -------------------------------------------------------- | ---------------------------: | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `keyOf`  | `(item:any, i:number) => any`                            |             `(item, i) => i` | Stable identity per item                              | If you *provide* `opts.keyOf`, DomX also tries to set `el.dataset.id = key` on rendered element nodes |
| `render` | `(item:any, i:number) => Node`                           | `item => Text(String(item))` | Creates a node for an item                            | Should return a Node; if you return Text nodes, dataset assignment is irrelevant                      |
| `update` | `(el:Node, item:any, i:number, isMount:boolean) => void` |                       `null` | Patch an existing node when item changes or is reused | Called on mount (`isMount=true`) and reuse (`isMount=false`)                                          |
| `empty`  | `() => Node`                                             |                       `null` | Placeholder node when list is empty                   | Inserted as a child of the root element                                                               |

✅ **Confirmed** performance thresholds:

* If list length ≥ **400**, reordering/placement is time-sliced with `timeSlice()` (budgeted placement loop)

✅ **Confirmed** scheduling policy source for list slicing:

* `bindList()` reads `getHelpersPolicy()` (fallback `{ mode:"microtask", sliceMs:7 }`)

This means:

* Calling `configureDomxScheduler()` often indirectly affects `bindList()` slicing because it tries to push the same `{ mode, sliceMs }` into `helpers.js`.

Example: keyed list with update hook

```js
import $ from "./domx.js";
import { signal } from "./effect-shim.js";

const items = signal([
  { id: "a", label: "Alpha" },
  { id: "b", label: "Beta" },
]);

$("#list").bindList(() => items(), {
  keyOf: (item) => item.id,
  render: (item) => {
    const li = document.createElement("li");
    li.textContent = item.label;
    return li;
  },
  update: (el, item) => {
    // el is whatever render() returned (here: <li>)
    el.textContent = item.label;
  },
  empty: () => document.createTextNode("No items."),
});
```

> Tip
> For best results, ensure `keyOf()` returns **stable** keys. If keys change between runs, DomX will treat items as different nodes and you’ll lose reuse benefits. 

---

# **6. Inspecting Configuration at Runtime (Devtools + Plugins)**

DomX exposes its configuration state via the public `domx` namespace:

* `domx.policy` — cooperative scheduler policy
* `domx.pipeline` — pipeline scheduling policy
* `domx.autoDispose` — auto-dispose runtime state
* `domx.configureScheduler`, `domx.configurePipeline`, `domx.configureAutoDispose` — configuration entry points 

Example: dump current runtime settings

```js
import { domx } from "./domx.js";

console.log("domx.policy", domx.policy);
console.log("domx.pipeline", domx.pipeline);
console.log("domx.autoDispose.enabled", domx.autoDispose.enabled);
```

✅ **Confirmed**: plugins receive the `domx` namespace during installation (`plugin.install(domx)`), and can read these fields to adapt behavior. 

---

# **7. Summary (What to Configure First)**

If you’re wiring DomX into a real app, configure in this order:

1. **Scheduler policy** (cooperative slicing): `configureDomxScheduler({ mode, sliceMs })`

   * affects `.batch()` directly and influences helpers-aligned slicing paths
2. **Auto-dispose** (leak safety when DOM changes outside DomX): `configureDomxAutoDispose({ enabled:true, root })` 
3. **Pipeline** (layout thrash prevention): `configureDomxPipeline({ mode, sliceMs })` 
4. Use per-call options only when needed:

   * `unsafe` HTML insertion
   * `clone` for node reuse
   * `parse/format` for `.model()`
   * `bindList()` hooks for large, reactive lists 

---

Reply: **“Begin Chapter 7”** to continue.

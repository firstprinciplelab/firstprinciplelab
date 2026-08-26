# **RawNode Reactive — `resources/assets/js/reactive/libs/bindings.js` Documentation**

## **CHAPTER 6 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Covers**

This chapter is the “control room” for `bindings.js` — everything you can tune **without changing your binding code**, including:

* **Scheduler policy** (microtask / rAF / idle)
* **Time slicing budget** (how aggressively bindings yield to the browser)
* **Priority lanes** (high → normal → low)
* **Per-binding options** (`opts.priority`)
* **Custom binders** (`registerBinder()`) for override + hardening
* **Instrumentation plugins** (`useBindingsPlugin()`)

All behaviors described here are **✅ Confirmed** by the module’s implementation. 

---

# **2. The Binding Scheduler Is Configurable (and Cooperative)**

`bindings.js` does **not** write to the DOM directly inside reactive effects. Instead, it:

1. Evaluates reactive sources inside an `effect()`
2. Enqueues a DOM write into a **lane-based queue**
3. Flushes the queue in **time-sliced** chunks
4. Wraps each flush inside `deferEffects(...)` so downstream effects coalesce

✅ Confirmed in the scheduler + `mountReactive()` implementation.  

### **2.1 Default scheduler values (computed at module init)**

On import, `bindings.js` reads the **directives scheduler policy** once:

* `mode` defaults to: `getDirectiveSchedulerPolicy().mode || "microtask"`
* `sliceMs` defaults to: `(getDirectiveSchedulerPolicy().budgetMs | 0) || 7`
* `defaultPriority` defaults to: `"normal"`

✅ Confirmed — the scheduler defaults are captured by an IIFE and stored in `SCHED`. 

> **Important**
>
> **Changing the directives policy later does not automatically change bindings.**
>
> `bindings.js` reads `getDirectiveSchedulerPolicy()` **once at import time**, and keeps its own copy afterward.
> If you want bindings to follow a new policy later, call `setBindingScheduler(...)` explicitly. ✅ Confirmed. 

---

# **3. `setBindingScheduler()`**

This is the main configuration API for responsiveness vs throughput.

## **3.1 Signature**

```js
setBindingScheduler({
  mode,
  sliceMs,
  defaultPriority
})
```

✅ Confirmed export. 

## **3.2 Options reference**

| Option            | Type                             |                                       Default | Meaning                                                  | Notes                                                        |
| ----------------- | -------------------------------- | --------------------------------------------: | -------------------------------------------------------- | ------------------------------------------------------------ |
| `mode`            | `"microtask" \| "raf" \| "idle"` |                Derived from directives policy | Controls *when* flush slices run                         | `"idle"` only takes effect if `requestIdleCallback` exists ✅ |
| `sliceMs`         | `number`                         | Derived from directives policy (fallback `7`) | Time budget per slice (ms)                               | Truncated to int via `\|0`; ignored if `<= 0` ✅              |
| `defaultPriority` | `"high" \| "normal" \| "low"`    |                                    `"normal"` | Lane used when a binding doesn’t specify `opts.priority` | Unknown values are ignored ✅                                 |

✅ Confirmed behavior. 

---

## **3.3 Mode semantics (what you actually get)**

### **`mode: "microtask"`**

* Flush runs via `queueMicrotask` (or Promise fallback).
* Best for: **fast UI feedback**, quick text updates, small DOM work.

✅ Confirmed: `tick()` selects microtask when not `"raf"` and not `"idle"`+RIC. 

### **`mode: "raf"`**

* Flush runs once per frame via `requestAnimationFrame`.
* Best for: **paint-aligned updates**, visual transitions, reducing “mid-frame churn”.

✅ Confirmed. 

### **`mode: "idle"`**

* Flush runs in `requestIdleCallback` slices.
* Best for: background/low urgency work (bulk class/style churn), pre-rendering, “never block input”.

✅ Confirmed, with a key constraint: if `requestIdleCallback` is not available, `"idle"` will not be set. 

> **Warning**
>
> Setting `{ mode: "idle" }` in a browser without `requestIdleCallback` will **silently keep the previous mode**.
> That’s by design in `setBindingScheduler()`. ✅ Confirmed. 

---

## **3.4 Recommended presets (practical, not magical)**

These are **usage recommendations**, not special “framework modes”.

### **Preset: Interactive UI (default-ish)**

```js
import { setBindingScheduler } from "./bindings.js";

setBindingScheduler({
  mode: "microtask",
  sliceMs: 7,
  defaultPriority: "normal",
});
```

Why:

* microtasks keep text/value updates feeling immediate
* 7ms slices usually stay under long-task thresholds on typical pages

### **Preset: Animation-friendly**

```js
setBindingScheduler({
  mode: "raf",
  sliceMs: 7,
  defaultPriority: "normal",
});
```

Why:

* binds flush just before paint, often producing smoother visual consistency

### **Preset: “Never block input” heavy pages**

```js
setBindingScheduler({
  mode: "idle",
  sliceMs: 6,
  defaultPriority: "low",
});
```

Why:

* pushes work into idle time when possible
* makes “bulk churn” less likely to interrupt typing/scrolling

> **Tip**
>
> If you use `"idle"`, keep `sliceMs` modest. It also affects how aggressively `classMap()` chunks work (see §4.3). ✅ Confirmed. 

---

# **4. Priority Lanes and Per-Binding Options**

Bindings are flushed in three lanes:

1. **High**
2. **Normal**
3. **Low**

And each slice drains high first, then normal, then low — **until the time budget expires**.

✅ Confirmed in `runSlice(...)`. 

## **4.1 The only per-binding option: `opts.priority`**

Every binding API in this module accepts an optional `opts` object (or passes it through), and the **only option that `bindings.js` itself consumes** is:

* `opts.priority: "high" | "normal" | "low"`

✅ Confirmed in `mountReactive(...)`. 

### Options table

| Option     | Type                          |                 Default | Meaning                | Notes                                                  |
| ---------- | ----------------------------- | ----------------------: | ---------------------- | ------------------------------------------------------ |
| `priority` | `"high" \| "normal" \| "low"` | `SCHED.defaultPriority` | Lane used for DOM work | Unknown values become `"normal"` via `laneFromStr()` ✅ |

✅ Confirmed. 

---

## **4.2 Built-in default priorities**

Some binders apply their own default priority (you can override it by passing `opts.priority`).

| Binder                                    | Default `priority` | Why                                        |
| ----------------------------------------- | -----------------: | ------------------------------------------ |
| `text()`                                  |           `"high"` | Text updates are user-visible and cheap ✅  |
| `classMap()`                              |            `"low"` | Class diffing can be heavy; it’s chunked ✅ |
| `styleMap()`                              |            `"low"` | Style updates can be numerous ✅            |
| `attr()`, `prop()`, `dataset()`, `aria()` |               none | They inherit `SCHED.defaultPriority` ✅     |

✅ Confirmed: `Object.assign({ priority: "high" }, opts)` in `text()`, and `{ priority: "low" }` defaults for `classMap()` and `styleMap()`.  

> **Tip**
>
> Passing `{ priority: "high" }` into `classMap()` works, because `Object.assign({ priority: "low" }, opts)` lets your `opts.priority` override the default. ✅ Confirmed. 

---

## **4.3 `sliceMs` impacts class churn more than you think**

`classMap()` computes a **chunk size** like this:

```js
const slice = Math.max(32, SCHED.sliceMs * 4);
```

That “slice” is not milliseconds — it’s **number of class operations per step**.

✅ Confirmed. 

Practical implication:

* If you raise `sliceMs`, `classMap()` will remove/add more classes per scheduled step.
* That can increase throughput, but also increases the risk of longer chunks (especially with huge class sets).

---

# **5. Instrumentation via `useBindingsPlugin()`**

`bindings.js` includes a tiny, **bindings-local** plugin bus. Plugins:

* are stored in a `Set`
* are invoked safely (errors swallowed)
* receive **payload objects** describing lifecycle events

✅ Confirmed. 

## **5.1 Plugin contract**

```js
useBindingsPlugin({
  onBindCreate(payload) {},
  onBindUpdate(payload) {},
  onBindError(err) {},
  onIdle(payload) {},
})
```

✅ Confirmed signature. 

### Hook payloads (exact shapes)

| Hook           | Called when                     | Payload                                 |
| -------------- | ------------------------------- | --------------------------------------- |
| `onBindCreate` | A binding is mounted            | `{ el, key }` ✅                         |
| `onBindUpdate` | A scheduled DOM apply succeeded | `{ el, key, next, prev, durationMs }` ✅ |
| `onBindError`  | A scheduled DOM apply threw     | `err` only ✅                            |
| `onIdle`       | All binding queues drained      | `{ ts }` where `ts = Date.now()` ✅      |

✅ Confirmed.  

> **Note**
>
> `onBindError` receives only the error object.
>
> Internally, `mountReactive()` *attempts* to pass metadata as a second argument, but `_plugCall()` only forwards a single `payload`.
> So your plugin should treat the error as the only input. ✅ Confirmed.  

---

## **5.2 Example: timing + logging plugin**

```js
import { useBindingsPlugin } from "./bindings.js";

const disposePlugin = useBindingsPlugin({
  onBindCreate({ el, key }) {
    console.log("[bind:create]", key, el);
  },
  onBindUpdate({ key, durationMs, next, prev }) {
    console.log("[bind:update]", key, { durationMs, prev, next });
  },
  onBindError(err) {
    console.warn("[bind:error]", err);
  },
  onIdle({ ts }) {
    // Called when the queue drains (advisory)
    console.log("[bind:idle]", new Date(ts).toISOString());
  },
});

// later:
// disposePlugin();
```

> **Tip**
>
> Because hooks are swallowed and never throw, plugins are best for **instrumentation**, not for enforcing invariants. ✅ Confirmed. 

---

# **6. Extending / Overriding Binding Resolution with `registerBinder()`**

`registerBinder(matcher, binderFn)` gives you a local registry that runs **before** the built-in bind routing.

✅ Confirmed resolution order:

1. `findLocalBinder(key)` checks registry from **last → first**
2. If found, it calls `binderFn(el, key, get, opts)`
3. Only if none matches does `bind(...)` fall back to built-in routing

✅ Confirmed.  

## **6.1 Signature**

```js
const disposeBinder = registerBinder(matcher, binderFn);
```

* `matcher` can be:

  * `string` (exact match)
  * `RegExp` (`.test(key)`)
  * `(key) => boolean`

* `binderFn` signature:

  * `(el, key, get, opts) => disposer`

✅ Confirmed. 

## **6.2 Gotcha: don’t call `bind()` with the same key from inside your binder**

If you do this:

```js
registerBinder("text", (el, key, get, opts) => {
  return bind(el, key, get, opts); // ❌ recursion
});
```

…it will re-enter `findLocalBinder(key)` and call the same binder again.

✅ Confirmed by the `bind()` implementation flow. 

Instead, call a *specific binder* like `text()`, `attr()`, etc.

---

## **6.3 Example: sanitize `href` and `src` at the binding layer**

This is a practical “hardening” pattern: treat user-provided URLs as unsafe unless explicitly allowed.

```js
import { registerBinder, attr } from "./bindings.js";

// Minimal allowlist (customize for your app)
function safeUrl(input) {
  const s = String(input ?? "");
  if (s.startsWith("http://") || s.startsWith("https://")) return s;
  if (s.startsWith("/") || s.startsWith("#")) return s;
  return ""; // strip anything else
}

const dispose = registerBinder(/^attr:(href|src)$/, (el, key, get, opts) => {
  const name = key.slice(5); // "href" or "src"
  return attr(el, name, () => safeUrl(get()), opts);
});

// later:
// dispose();
```

✅ This works because `attr()` still uses the internal scheduler + plugin hooks, but you’ve wrapped the getter with your own sanitization logic.  

---

## **6.4 Example: install a naming convention binder (BEM / tokens)**

```js
import { registerBinder, classMap } from "./bindings.js";

function bem(block, mods) {
  const out = new Set([block]);
  if (mods && typeof mods === "object") {
    for (const k in mods) {
      if (mods[k]) out.add(`${block}--${k}`);
    }
  }
  return out;
}

registerBinder("class:bem", (el, key, get, opts) => {
  return classMap(el, () => bem("card", get()), opts);
});
```

Usage:

```js
import { bind } from "./bindings.js";
import { signal } from "./effect-shim.js";

const mods = signal({ featured: true, disabled: false });

bind(document.querySelector("#x"), "class:bem", mods);
```

> **Note**
>
> This binder is a *key convention* you invented (`"class:bem"`).
> The framework won’t generate it for you — but now you can standardize it across your app with one registration.

---

# **7. Aligning Bindings with Directives Scheduling**

`bindings.js` inherits initial defaults from `directives.js` policy (`getDirectiveSchedulerPolicy()`). ✅ 

If your app also uses directives (`r-on`, `r-bind`, etc.), you generally want both systems to feel consistent.

## **7.1 Simple alignment (explicitly set both)**

```js
import { setDirectiveSchedulerPolicy } from "./directives.js";
import { setBindingScheduler } from "./bindings.js";

setDirectiveSchedulerPolicy({ mode: "raf", budgetMs: 8 });

// bindings does NOT auto-follow changes after import, so set it too:
setBindingScheduler({ mode: "raf", sliceMs: 8 });
```

✅ Confirmed: directives policy is separate state; bindings reads it once at init. 

## **7.2 Hard alignment at startup (dynamic import order)**

If you want bindings to capture the directives policy at import-time:

```js
// main.js (module)
const directives = await import("./directives.js");
directives.setDirectiveSchedulerPolicy({ mode: "idle", budgetMs: 6 });

const bindings = await import("./bindings.js");
// bindings now initializes from the directives policy (captured at import)
```

---

# **8. Using `postMeasure()` Correctly**

`postMeasure(fn)` schedules `fn` into the next `requestAnimationFrame` callback (or a `setTimeout(0)` fallback).

✅ Confirmed. 

### What it’s good for

* reading layout after a wave of binding writes
* scroll/size calculations without mixing reads and writes in the same turn

```js
import { bind, postMeasure } from "./bindings.js";
import { signal } from "./effect-shim.js";

const open = signal(false);
const panel = document.querySelector("#panel");

bind(panel, "class", () => ({ open: open() }), { priority: "high" });

open.set(true);

postMeasure(() => {
  // after the next rAF tick
  console.log("panel height:", panel.getBoundingClientRect().height);
});
```

> **Note**
>
> `postMeasure()` is a scheduling helper. It does not “await” all pending binding work.
> If you need instrumentation, use `useBindingsPlugin({ onIdle })`. ✅  

---

# **9. Edge Cases & Configuration Gotchas**

### **9.1 Select multiple arrays in `prop("value")`**

The code contains a comment claiming support for `<select multiple>` arrays, but the array-handling branch is placed *after* a `return` that triggers for `name === "value"`.

✅ Confirmed: as written, the `<select multiple>` array branch is unreachable. 

Practical takeaway:

* If you pass an array as a `value`, it will be converted to a string in the earlier branch (`asString(v)`).
* If you need true multi-select array support, consider a **custom binder** (Chapter 9 covers more troubleshooting patterns).

### **9.2 `sliceMs` does not time-slice your own heavy binder**

Time slicing happens between queued tasks, but a single task can still be heavy if you do too much work inside one `apply(...)` or custom binder.

Best practice:

* keep your apply functions small
* use low priority for bulky operations
* chunk large loops manually if needed (like `classMap()` does) ✅ 

---

# **10. Chapter Summary**

In `bindings.js`, configuration is intentionally minimal but powerful:

* `setBindingScheduler(...)` tunes **when** and **how long** bindings flush. ✅ 
* `opts.priority` tunes **what gets updated first**. ✅ 
* `useBindingsPlugin(...)` gives you safe lifecycle instrumentation. ✅ 
* `registerBinder(...)` lets you override/extend key resolution — great for conventions and security hardening. ✅ 
* `postMeasure(...)` helps you separate layout reads from DOM writes. ✅ 

---

**Reply: “Begin Chapter 7” to continue.**

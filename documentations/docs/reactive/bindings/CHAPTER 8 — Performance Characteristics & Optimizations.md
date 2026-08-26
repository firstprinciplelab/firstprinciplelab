# **RawNode Reactive — `bindings.js` Documentation**

## **CHAPTER 8 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Performance Philosophy: “Never Block the UI”**

`bindings.js` is explicitly designed around **cooperative, non-blocking DOM work**:

* Updates are **queued** into **priority lanes** (`high → normal → low`) and drained in **time-sliced** batches. ✅ Confirmed
* Draining happens using a selectable scheduling mode:

  * **microtask** (default)
  * **requestAnimationFrame**
  * **requestIdleCallback** (when available) ✅ Confirmed
* While draining, it wraps DOM work in `deferEffects(...)` so effect flushes are **coalesced** until after the DOM write wave finishes. ✅ Confirmed

> Note
> The module’s own header calls out the intention clearly: ~7ms default slices, lane-aware draining, chunking for heavy class/style churn, and avoiding long tasks. ✅ Confirmed

---

# **2. The Real Hot Path (What Actually Runs Per Update)**

Every binding created via `bind(...)`, `text(...)`, `attr(...)`, etc. ultimately uses the shared internal helper `mountReactive(...)`. ✅ Confirmed

### **2.1 “Signal changed → DOM changed” pipeline**

Each update wave looks like:

```
rxEffect(() => {
  const next = get();                // compute new value
  schedule(() => apply(el,next,prev), lane);
})
```

✅ Confirmed

### **2.2 What is measured as `durationMs` (important!)**

`mountReactive` measures `t0` **before** `get()` and reports:

* `durationMs = now() - t0`
* computed at the end of the scheduled DOM apply ✅ Confirmed

This means `durationMs` is best interpreted as:

* **end-to-end update latency** (“reactive read + queue delay + apply”)
* not a pure “DOM apply cost”

✅ Confirmed

---

# **3. Scheduler Costs & Scaling Behavior**

## **3.1 Lane queues & time slicing**

Bindings queue functions into `Q = [[], [], []]` (FIFO per lane). ✅ Confirmed

A drain slice:

1. picks a **budget**

   * `deadline.timeRemaining()` when in idle callback
   * otherwise `SCHED.sliceMs` ✅ Confirmed
2. drains `high`, then `normal`, then `low`, stopping when budget is exhausted ✅ Confirmed

## **3.2 Queue operations are not “free”**

The drain loop uses:

* `push()` to enqueue ✅ Confirmed
* `shift()` to dequeue ✅ Confirmed

> Note
> In JavaScript, `Array#shift()` can be **O(n)** in the worst case (engine-dependent). This is usually fine for modest queue sizes, but it *can* matter if you enqueue extremely large numbers of tiny work units.

✅ Confirmed it uses `shift()`

---

# **4. Complexity Table: What’s O(1) vs O(n) in Practice**

This is the “real-world” cost model you can use when deciding which binder to use.

| Binding API  | Typical Update Cost | What “n” means         | Notes                                                                         |
| ------------ | ------------------: | ---------------------- | ----------------------------------------------------------------------------- |
| `text()`     |               ~O(1) | —                      | Just sets `textContent`. ✅ Confirmed                                          |
| `attr()`     |               ~O(1) | —                      | Remove-on-nullish, boolean semantics; supports namespaced attrs. ✅ Confirmed  |
| `prop()`     |               ~O(1) | —                      | Special-cases value/checked/disabled; caret-safe for text inputs. ✅ Confirmed |
| `dataset()`  |                O(n) | number of dataset keys | Diffs keys + clones `prev`. ✅ Confirmed                                       |
| `aria()`     |                O(n) | number of aria keys    | Diffs keys + kebab-cases + normalizes booleans. ✅ Confirmed                   |
| `styleMap()` |                O(n) | number of style keys   | Diffs keys + clones `prev`. ✅ Confirmed                                       |
| `classMap()` |    O(n) but chunked | number of classes      | Builds sets, diffs, then chunked remove/add. ✅ Confirmed                      |

---

# **5. Scheduler Tuning: How to Pick `mode`, `sliceMs`, and Priorities**

## **5.1 Defaults come from directives (at module init)**

At module initialization, `bindings.js` reads `getDirectiveSchedulerPolicy()` and uses:

* `mode: pol.mode || "microtask"`
* `sliceMs: (pol.budgetMs)|0 || 7`
* `defaultPriority: "normal"` ✅ Confirmed

Directives’ default policy is:

* `{ mode: "microtask", budgetMs: 7 }` ✅ Confirmed

> Warning
> ✅ Confirmed: `bindings.js` reads the directive policy **once** during initialization (it stores it into `SCHED`). If you later change directives policy, bindings won’t automatically follow it unless you call `setBindingScheduler(...)` yourself. This follows directly from the one-time `initSchedDefaults()` IIFE. ✅ Confirmed

## **5.2 `setBindingScheduler(...)` in performance terms**

`setBindingScheduler({ mode, sliceMs, defaultPriority })` lets you tune:

* **mode**

  * `"raf"` always allowed
  * `"idle"` only if `requestIdleCallback` exists
  * `"microtask"` always allowed ✅ Confirmed
* **sliceMs**

  * must be `> 0` and becomes an integer via `|0` ✅ Confirmed
* **defaultPriority**

  * `"high" | "normal" | "low"` ✅ Confirmed

### Recommended presets (🧪 opinionated guidance)

These are *not enforced by code*—they’re practical defaults based on how browsers schedule work.

#### **Preset A — UI-first (most apps)**

```js
import { setBindingScheduler } from "./bindings.js";

setBindingScheduler({
  mode: "raf",
  sliceMs: 7,
  defaultPriority: "normal",
});
```

* 🧪 Helps ensure slices align with frames.

#### **Preset B — Background/low-urgency dashboards**

```js
setBindingScheduler({
  mode: "idle",       // only if supported
  sliceMs: 8,
  defaultPriority: "low",
});
```

* 🧪 Lets the browser prioritize responsiveness.

#### **Preset C — “Immediate feel” micro-updates**

```js
setBindingScheduler({
  mode: "microtask",
  sliceMs: 4,
  defaultPriority: "high",
});
```

* 🧪 Best for tiny, frequent updates.
* ⚠️ Needs verification in *your* app: repeated microtask slices can delay paint if you keep the queue full (a browser/event-loop reality, not a bindings.js bug).

---

# **6. Binding Priorities: The Easiest Performance Win**

Each binding can set `{ priority: "high" | "normal" | "low" }`, which maps to lanes. ✅ Confirmed

Built-ins already make smart choices:

* `text()` defaults to `{ priority: "high" }` ✅ Confirmed
* `classMap()` defaults to `{ priority: "low" }` ✅ Confirmed
* `styleMap()` defaults to `{ priority: "low" }` ✅ Confirmed

### Practical rule

* **High priority:** user-visible text/value changes (typing feedback, counters)
* **Low priority:** cosmetic updates (class/style churn during transitions)

Example: force “typing responsiveness” even under load:

```js
import { prop } from "./bindings.js";

const off = prop(inputEl, "value", () => searchQuery(), { priority: "high" });
```

✅ Confirmed `prop(..., opts)` accepts priority through `mountReactive`’s opts pass-through

---

# **7. Chunking Behavior: Why `classMap()` Survives Stress Tests**

`classMap()` doesn’t just diff; it **chunks removals then adds** and re-schedules itself in the low lane. ✅ Confirmed

Key behaviors:

* Converts input into a `Set` (`string | array | Set | object`) ✅ Confirmed
* Builds `rem[]` and `add[]` by comparing `prev` and `next` ✅ Confirmed
* Computes chunk size:

  * `slice = Math.max(32, SCHED.sliceMs * 4)` ✅ Confirmed
* Applies changes in steps, each step scheduling the next:

  * `schedule(stepRem, L_LOW)` then `schedule(stepAdd, L_LOW)` ✅ Confirmed

> Tip
> If you’re animating or toggling many classes (e.g. route transitions), prefer `classMap()` over setting `className` directly—it’s explicitly designed to avoid long synchronous loops. ✅ Confirmed chunking design

---

# **8. Memory & Cleanup: The “Silent Perf Killer”**

## **8.1 Every binding allocates an effect + closure state**

`mountReactive(...)` creates a `rxEffect(...)` and captures:

* the element reference
* the getter
* `prev` (previous value) ✅ Confirmed

Each binding returns a **disposer** that calls `stop()` from the effect. ✅ Confirmed

## **8.2 Bindings do not auto-dispose just because the node is removed**

Before applying, bindings only check:

```js
function isElement(n) {
  return !!(n && n.nodeType === 1);
}
```

✅ Confirmed

That means a detached element is still `nodeType === 1`, so the binding may continue to run unless you call the disposer.

> Warning
> ✅ Confirmed: If you don’t call disposers, you can end up with “zombie bindings” that keep scheduling work and keep DOM nodes alive in memory.

## **8.3 Practical cleanup patterns (copy/paste ready)**

### Pattern A — Manual component-style cleanup (recommended baseline)

```js
import { bind } from "./bindings.js";

export function mountWidget(root) {
  const disposers = [];

  disposers.push(bind(root.querySelector("#title"), "text", () => title()));
  disposers.push(bind(root.querySelector("#box"), "class", () => ({ active: isActive() })));

  return () => {
    for (const off of disposers) {
      try { off(); } catch {}
    }
  };
}
```

### Pattern B — MutationObserver auto-dispose (🧪 optional)

This is useful if you’re building a small “binding host” without a framework cleanup layer.

```js
import { bind } from "./bindings.js";

export function bindWithAutoDispose(el, key, src, opts) {
  const off = bind(el, key, src, opts);

  const mo = new MutationObserver(() => {
    if (!el.isConnected) {
      try { off(); } finally { mo.disconnect(); }
    }
  });

  // Observe document changes (lightweight when used sparingly)
  mo.observe(document, { childList: true, subtree: true });

  return () => { off(); mo.disconnect(); };
}
```

🧪 Optional because it trades CPU for safety.

---

# **9. Measuring & Profiling: Using `useBindingsPlugin(...)` Correctly**

## **9.1 Plugin hooks add overhead (by design)**

Plugins are stored in a `Set` and invoked via `_plugCall(...)`, which **swallows plugin exceptions** so instrumentation can’t crash bindings. ✅ Confirmed

Hook call sites:

* `onBindCreate({ el, key })` ✅ Confirmed
* `onBindUpdate({ el, key, next, prev, durationMs })` ✅ Confirmed
* `onIdle({ ts })` when queues drain completely ✅ Confirmed
* `onBindError(err)` (but see note below) ✅ Confirmed

> Warning
> ✅ Confirmed: `onBindError` is invoked as `_plugCall("onBindError", err, {el,key})`, but `_plugCall` only forwards its second argument (`payload`). Extra arguments are ignored in JS. So your `onBindError` hook receives the error object, not `{el,key}`. ✅ Confirmed

## **9.2 Lightweight “top slow keys” profiler (copy/paste)**

```js
import { useBindingsPlugin } from "./bindings.js";

const stats = new Map();

useBindingsPlugin({
  onBindUpdate({ key, durationMs }) {
    const s = stats.get(key) || { count: 0, total: 0, max: 0 };
    s.count++;
    s.total += durationMs;
    if (durationMs > s.max) s.max = durationMs;
    stats.set(key, s);
  },

  onIdle() {
    const rows = [];
    for (const [key, s] of stats) {
      rows.push({
        key,
        count: s.count,
        avgMs: +(s.total / s.count).toFixed(2),
        maxMs: +s.max.toFixed(2),
      });
    }
    rows.sort((a, b) => b.maxMs - a.maxMs);
    console.table(rows.slice(0, 10));
  },
});
```

✅ Confirmed hook payload shapes for `onBindUpdate` and `onIdle`

---

# **10. High-Leverage Optimization Checklist**

Use this as a “production readiness” pass.

### **✅ Confirmed optimizations directly supported by the module**

* Use **priorities**:

  * keep user-visible updates high priority (`text`, `prop:value`),
  * keep cosmetics low priority (`classMap`, `styleMap`). ✅ Confirmed defaults
* For massive class churn, use `classMap()` so you get **diff + chunking**. ✅ Confirmed
* Tune `sliceMs` and `mode` with `setBindingScheduler(...)`. ✅ Confirmed

### **🧪 Recommended usage patterns (app-level)**

* Wrap multiple state changes in a `batch(...)` so effects coalesce (from `effect-shim.js`). ✅ Confirmed `batch` exists and calls `coreBatch`
* Prefer one `dataset(...)` or `aria(...)` map update over many per-key binds if you update many keys together (reduces number of effects).

### **Avoid this**

* Thousands of bindings without cleanup (zombie effects + retained nodes). ✅ Confirmed disposer model and lack of “isConnected” check
* Attaching heavy work to `onBindUpdate` plugins in production (plugins run on every update). ✅ Confirmed plugin fanout behavior

---

## **Chapter 8 Summary**

* Bindings are built on a **lane-aware, time-sliced scheduler** with optional `microtask/raf/idle` modes. ✅ Confirmed
* `classMap()` is the standout performer under stress because it **diffs and chunks** updates. ✅ Confirmed
* The biggest real-world performance issue is **missing cleanup**—bindings do not auto-dispose when nodes are removed. ✅ Confirmed
* Plugins are safe and non-throwing, but **they cost CPU** and should be used thoughtfully. ✅ Confirmed

---

Reply: **“Begin Chapter 9”** to continue.

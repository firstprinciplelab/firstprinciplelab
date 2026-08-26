# **RawNode Reactive Plugins — `resources/assets/js/reactive/component/plugins.js` Documentation**

## **CHAPTER 8 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter is about **real runtime costs** in the RawNode Reactive Plugins module:

* what operations are **hot paths**,
* what’s **O(1) vs O(n)** in practice,
* how to **tune scheduling** to keep UI responsive,
* and how to **measure + improve** plugin overhead using built-in diagnostics.

Everything here is derived from the actual implementation: cooperative task scheduling, per-hook dispatch, scope merging, and bounded diagnostics. ✅ Confirmed by code. 

---

# **2. The Two Hot Paths You Must Respect**

Most performance decisions in this module are governed by two internal loops:

## **2.1 The cooperative scheduler drain loop**

`ctx.schedule()` pushes tasks into one of three priority queues and schedules a drain. Draining runs within a time budget (`sliceMs`) and processes tasks from `high → normal → low`. ✅ Confirmed. 

Key details:

* Queues are stored in `Q = { high: [], normal: [], low: [] }`. ✅ Confirmed. 
* Drain is **time-sliced** using either:

  * **microtasks** (default),
  * **`requestAnimationFrame`** (“raf” mode),
  * **`requestIdleCallback`** (“idle” mode, if available). ✅ Confirmed. 

> Tip
> If your plugins do any “lots of little work” (DOM scanning, telemetry batching, cache warming), move it into `ctx.schedule()` and keep each task chunk small.

---

## **2.2 The hook dispatch loop**

Calling a hook (via internal `dispatchHook()` and the exported legacy `_callPlugins()`) does:

1. Build the active plugin list (global registry + current scope extras).
2. Sort by priority and name.
3. Invoke each plugin hook synchronously (error-isolated).
4. Track perf counters per plugin/hook.
5. Collect per-instance disposers and run them automatically on `onUnmount`. ✅ Confirmed. 

**Important implication:** even if plugin hook bodies are small, dispatch has **fixed overhead** per plugin per hook call (list building + sorting + ctx creation + perf book-keeping). ✅ Confirmed. 

---

# **3. Complexity Cheat Sheet**

The following table describes the *module’s own* overhead. Your hook code may dominate total runtime.

| Operation                           | Runtime cost (module overhead) | Notes                                                                                                   |                                                          |
| ----------------------------------- | -----------------------------: | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `register(plugin)`                  |                          ~O(1) | Map lookup + insert; setup may run once. ✅ Confirmed registry uses `Map`.                               |                                                          |
| `enable(name)` / `disable(name)`    |                          ~O(1) | Flag flip; enable also ensures setup ran. ✅ Confirmed by behavior in registry.                          |                                                          |
| `use(plugin                         |                    plugins[])` | O(k)                                                                                                    | Adds k plugin metas to current scope list. ✅ Confirmed.  |
| `withPlugins(plugins, fn)`          |                      O(k) + fn | Push scope → `use()` → pop scope. ✅ Confirmed.                                                          |                                                          |
| Hook dispatch (`_callPlugins(...)`) |                 O(P log P + P) | Build active list + sort + call P hooks; can be worse with many scoped extras (see §3.2). ✅ Confirmed.  |                                                          |
| `ctx.schedule(fn)` enqueue          |                          ~O(1) | Push to bucket array + schedule drain. ✅ Confirmed.                                                     |                                                          |
| Scheduler drain                     |           O(T) tasks per slice | Uses a time budget and keeps draining while work remains. ✅ Confirmed.                                  |                                                          |

### **3.1 Scheduler queue shape warning**

Tasks are removed using `Array.prototype.shift()` (`q.shift()`). ✅ Confirmed. 

* ✅ Confirmed: the implementation uses arrays + `shift()`.
* ⚠️ Needs verification (engine-dependent): `shift()` can be **O(n)** per call in some JS engines due to reindexing semantics.
* Practical guidance: **keep queued tasks small and bounded**, and avoid enqueueing thousands of micro tasks in a single burst.

---

### **3.2 Scope merge dedupe can become quadratic**

When building the active plugin list, scoped extras that overlap global plugins are deduped via `base.some(...)`. ✅ Confirmed. 

That means:

* ✅ Confirmed: merging is linear-ish for normal plugin counts.
* ⚠️ Needs verification (workload-dependent): worst-case behavior can trend toward O(n²) if you push many scoped plugins repeatedly with overlapping names.

**Best practice:** keep scope-local plugin lists **small**, and prefer global registration for “always-on” plugins.

---

# **4. Scheduler Tuning (Your Biggest Lever)**

The plugin scheduler has two tunables:

* `mode`: `"microtask" | "raf" | "idle"`
* `sliceMs`: positive integer (time budget per drain slice)

Defaults:

* The scheduler **mirrors directive scheduler policy** at initialization time (if available), using `policy.mode` and `policy.budgetMs`, and falls back to `mode="microtask"` and `sliceMs=7`. ✅ Confirmed. 

Configure it:

```js
import { configurePluginScheduler } from "./resources/assets/js/reactive/component/plugins.js";

// Most responsive for UI-heavy apps (yields to frames)
configurePluginScheduler({ mode: "raf", sliceMs: 8 });

// Background-ish mode (only if requestIdleCallback exists)
configurePluginScheduler({ mode: "idle", sliceMs: 12 });

// Lowest overhead (but easiest to block UI if you enqueue heavy work)
configurePluginScheduler({ mode: "microtask", sliceMs: 7 });
```

✅ Confirmed API + guards. 

> Note
> The scheduler mode affects how drains are scheduled (`microtask`/`raf`/`idle`). ✅ Confirmed. 

---

## **4.1 `ctx.schedule()` priority lanes**

`ctx.schedule(fn, opts)` chooses one of three priority buckets:

* `"high"`
* `"normal"`
* `"low"`

✅ Confirmed. 

Example: defer non-critical analytics flush work until low priority:

```js
import { register, use } from "./resources/assets/js/reactive/component/plugins.js";

const AnalyticsPlugin = {
  name: "analytics",
  onMount(inst, ctx) {
    let buffered = [];

    // imagine you push events into buffered somewhere else...
    function flushChunk() {
      // send only a small chunk per slice
      const chunk = buffered.splice(0, 25);
      if (chunk.length) {
        // send chunk...
      }
      if (buffered.length) {
        ctx.schedule(flushChunk, { priority: "low", tag: "analytics:flush" });
      }
    }

    ctx.schedule(flushChunk, { priority: "low", tag: "analytics:init" });
  },
};

register(AnalyticsPlugin);
use(AnalyticsPlugin);
```

---

## **4.2 Important gotcha: `opts.lane` is currently not used**

The `schedule()` helper reads `opts.lane`, but the current implementation does **not** use it to choose the drain mechanism or bucket. ✅ Confirmed: `lane` is computed but not consumed. 

So:

* ✅ Confirmed: `priority` changes the queue bucket.
* ✅ Confirmed: `mode` (`configurePluginScheduler`) changes how drains are scheduled.
* 🧪 Experimental / optional: `lane` appears intended for future mapping, but has no effect today.

> Warning
> Don’t rely on `{ lane: "raf" }` to force rAF scheduling. If you want rAF scheduling, set `configurePluginScheduler({ mode: "raf" })`. ✅ Confirmed. 

---

# **5. Reducing Hook Dispatch Overhead**

Every hook call does at least:

* active list build + sort, ✅ Confirmed. 
* per-plugin ctx creation (`_ctxFor(meta)` returns a new frozen object), ✅ Confirmed. 
* timing + perf record, ✅ Confirmed. 
* error isolation (try/catch), ✅ Confirmed. 

That’s the price of stability and diagnostics.

### **5.1 Prefer fewer hooks over many tiny plugins**

If you have 10 plugins that all implement `beforeUpdate`, and your component runtime calls that hook frequently, overhead grows roughly linearly with plugin count. ✅ Confirmed dispatch calls each active plugin sequentially. 

**Optimization pattern:** one “orchestrator” plugin that conditionally runs sub-features:

```js
const Orchestrator = {
  name: "app.orchestrator",
  beforeUpdate(inst, ctx) {
    // Quick branching is cheaper than dispatching another plugin
    if (inst.debug) {
      // do dev-only work
    }
  },
};
```

---

### **5.2 Keep `beforeUpdate` / `afterUpdate` extremely lean**

These hooks are the most likely to be called often (depending on your component system). This module doesn’t throttle them—it calls synchronously. ✅ Confirmed sync dispatch behavior. 

> Tip
> A good rule: `beforeUpdate` and `afterUpdate` should do **O(1)** work and schedule everything else via `ctx.schedule()`.

---

### **5.3 Use hook-level disposal instead of long-lived global watchers**

When a hook returns a function, it is captured and automatically executed on `onUnmount`. ✅ Confirmed. 

That means you can safely attach resources per instance without leaking.

Example: lightweight per-instance listeners (fast + clean):

```js
import { register } from "./resources/assets/js/reactive/component/plugins.js";

const ResizePlugin = {
  name: "ui.resize",
  capabilities: ["dom"],

  onMount(inst, ctx) {
    const onResize = () => {
      // keep it cheap; schedule expensive computations
      ctx.schedule(() => {
        // expensive layout-related calculation
      }, { priority: "low", tag: "ui.resize:calc" });
    };

    window.addEventListener("resize", onResize, { passive: true });

    // disposer auto-runs when host calls onUnmount
    return () => window.removeEventListener("resize", onResize);
  },
};

register(ResizePlugin);
```

✅ Confirmed disposer collection model. 

---

# **6. Memory Characteristics (What Leaks vs What Doesn’t)**

## **6.1 Per-instance cleanup storage is WeakMap-based**

Per-instance hook disposers are stored in:

* `INSTANCE_CLEANUPS: WeakMap<instance, Map<pluginName, Disposer[]>>` ✅ Confirmed. 

Implications:

* ✅ Confirmed: if an instance becomes unreachable and was never unmounted, the WeakMap entry can still be GC’d (host GC semantics apply).
* ✅ Confirmed: if the host properly calls `onUnmount`, the module eagerly drains disposers and deletes the entry. 

> Warning
> The module can only auto-clean disposers when the host *actually dispatches* `onUnmount`. If you create instances without unmounting them, you can still leak resources (event listeners, intervals) inside your own plugin logic.

---

## **6.2 Diagnostics are bounded (mostly)**

Errors are stored in a bounded ring buffer:

* `DIAG.ring = 128`
* oldest errors are dropped via `shift()` when full ✅ Confirmed. 

Perf metrics are stored in a `Map` keyed by plugin name, and only grow with the number of registered plugins. ✅ Confirmed. 

---

# **7. Built-In Profiling: `getPluginDiagnostics()`**

If you’re optimizing, don’t guess—measure.

`getPluginDiagnostics()` returns:

* current scheduler config (`mode`, `sliceMs`)
* per-plugin perf counters: `calls`, `timeMs`, `maxMs`
* recent errors snapshot (`errors`) ✅ Confirmed. 

Example: print the top hooks by total time:

```js
import { getPluginDiagnostics } from "./resources/assets/js/reactive/component/plugins.js";

const diag = getPluginDiagnostics();

const rows = [];
for (const p of diag.plugins) {
  for (const hook of Object.keys(p.timeMs || {})) {
    rows.push({
      plugin: p.name,
      hook,
      calls: (p.calls && p.calls[hook]) || 0,
      timeMs: (p.timeMs && p.timeMs[hook]) || 0,
      maxMs: (p.maxMs && p.maxMs[hook]) || 0,
    });
  }
}

// Sort by total time desc
rows.sort((a, b) => b.timeMs - a.timeMs);

console.table(rows.slice(0, 10));
```

> Tip
> If `maxMs` for a hook spikes, it usually means “one-time heavy work” happened in a synchronous hook—move it behind `ctx.schedule()` with chunking.

---

# **8. “Avoid This” List (Performance Footguns)**

## ✅ Avoid 1: Big synchronous work inside hooks

Because dispatch is synchronous and error-isolated (it won’t stop you), you can accidentally block the main thread. ✅ Confirmed dispatch is synchronous. 

**Instead:** split into small slices:

```js
const ChunkyPlugin = {
  name: "chunky",

  onMount(inst, ctx) {
    let i = 0;

    function chunk() {
      // small chunk per tick
      for (let k = 0; k < 2000; k++) i += k;
      if (i < 1e7) ctx.schedule(chunk, { priority: "low", tag: "chunky:work" });
    }

    ctx.schedule(chunk, { priority: "low", tag: "chunky:init" });
  },
};
```

---

## ✅ Avoid 2: Calling `getInstalledPlugins()` / `getPluginDiagnostics()` in a render loop

Both functions allocate arrays and clone data for safety. ✅ Confirmed they build arrays and return snapshots. 

Call them from devtools panels, debug commands, or periodic sampling—not per frame.

---

## ✅ Avoid 3: Overusing ephemeral scoped plugins

Scoped extras are merged and deduped each dispatch; too many scoped extras can inflate overhead. ✅ Confirmed merging + dedupe. 

Prefer global registration for stable functionality; use `withPlugins()` for “temporary instrumentation” or “subtree-only behavior”. ✅ Confirmed `withPlugins()` scope push/pop. 

---

## ✅ Avoid 4: Relying on `{ lane: ... }` for scheduling behavior

As noted earlier, `lane` is currently not used. ✅ Confirmed. 

Use `configurePluginScheduler({ mode })` for actual drain strategy control. ✅ Confirmed. 

---

# **9. Summary**

Performance in this module is dominated by:

1. **Hook dispatch cost** (list merge + sort + per-plugin ctx creation + sync calls). ✅ Confirmed. 
2. **Scheduled background work cost** (queue growth + chunk size + drain time slicing). ✅ Confirmed. 

Your best optimizations are:

* keep high-frequency hooks lean (`beforeUpdate`/`afterUpdate`),
* move heavy work behind `ctx.schedule()` and chunk it,
* tune scheduler `mode/sliceMs`,
* and profile using `getPluginDiagnostics()`.

---

Reply: **“Begin Chapter 9”** to continue.

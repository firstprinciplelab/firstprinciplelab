# **RawNode Reactive — `reactivity.js` Documentation**

## **CHAPTER 1 — Overview, Goals & Quick Start**

*(Production-Grade, Enterprise-Level Documentation)*

---

## **Table of Contents (Full Doc Plan)**

* **CHAPTER 1 — Overview, Goals & Quick Start** *(you are here)*
* **CHAPTER 2 — Mental Model: Fine‑Grained Graph + Priority Scheduler**
* **CHAPTER 3 — Core Primitives API: `signal()`, `effect()`, `computed()`, `memo()`**
* **CHAPTER 4 — Scheduling & Control Flow API: `batch()`, `startTransition()`, `nextTick()`, `createScheduler()`**
* **CHAPTER 5 — Reactive Proxies API: `reactive()`, `readonly()`, shallow variants, Map/Set semantics**
* **CHAPTER 6 — Ref & Collection Ergonomics: `ref()`, `customRef()`, `proxyRefs()`, `proxyMapRefs()`…**
* **CHAPTER 7 — Scopes, Lifecycle, Context: `effectScope()`, `createLifecycle()`, `createContext()`**
* **CHAPTER 8 — Watchers: `watchEffect()`, `watch()`, flush modes, deep traversal**
* **CHAPTER 9 — React‑like Hooks (non‑React runtime): `useState()`, `useEffect()`, `useTransition()`**
* **CHAPTER 10 — Recipes (≥8): Real‑World Patterns**
* **CHAPTER 11 — Performance Characteristics & Optimizations**
* **CHAPTER 12 — Debugging & Troubleshooting**
* **CHAPTER 13 — Security & Safety Notes**
* **CHAPTER 14 — Compatibility**
* **CHAPTER 15 — FAQ**
* **CHAPTER 16 — Reference Appendix (Glossary, Hook Names, State Snapshots)**

---

# **1. What This Module Is**

`resources/assets/js/reactive/libs/reactivity.js` is RawNode Reactive’s **zero‑dependency fine‑grained reactivity engine**, built around:

* **Signals** (mutable reactive cells)
* **Computeds** (lazy derived state)
* **Effects** (side effects that re-run when dependencies change)
* A **cooperative, priority‑aware scheduler** that time-slices work and can yield to animation frames / idle time
* A **plugin bus** for instrumentation (profiling, devtools, analytics)
* A **Vue-like + React-like compatibility layer** (refs, watch, hook-shaped APIs) layered on top of the core primitives

All of that is implemented inside a single ESM module, with no external imports. ✅ Confirmed by the module header and implementation approach. 

> Note
> The header comment mentions an “IIFE/UMD wrapper follows at end”, but in the provided `reactivity.js` source snapshot the file ends after the exported APIs and does **not** include such a wrapper. Treat the module as **ESM-first** in this codebase. 

---

# **2. Who Should Use It (And Why)**

Use `reactivity.js` if you want:

* **Fine‑grained updates** (no Virtual DOM) where only the consumers of a changed value re-run.
* A **small runtime core** with **instrumentation hooks** (plugins) that can never crash the app.
* **Framework-level ergonomics** (Vue-ish refs/watch, React-ish hooks) without the framework overhead.
* A scheduler that can:

  * prioritize “urgent” work (`high`)
  * deprioritize transition work (`low`)
  * **yield** to keep the main thread responsive

These goals are explicit in the module’s design: fine‑grained engine + cooperative scheduler + plugin bus. 

---

# **3. When To Use It vs When Not To**

## **3.1 Use It When…**

* You need **reactivity primitives** for UI state, routing state, component state, or data models.
* You want **deterministic cleanup**:

  * effect cleanup functions
  * `onCleanup()` chaining
  * `effectScope()` grouping for teardown (component/route subtree style)
* You want to instrument the reactive runtime via a plugin bus:

  * signal creation/sets
  * effect scheduling/runs/disposal
  * computed evaluation boundaries
  * idle points

✅ Confirmed exports and internal lifecycle hooks exist for these behaviors. 

## **3.2 Avoid It When…**

* You want a “run everything on each render” model (React render loop). This engine is **dependency-graph driven**, not render-loop driven.
* You need strong guarantees about “synchronous effects” running in the same call stack as the mutation. In this engine, updates are **scheduled** (microtask-driven) even when “sync-ish” options exist (you’ll learn the exact semantics in later chapters). ✅ Confirmed scheduling is microtask-based via `qMicro(flushLoop)`. 
* You don’t want Proxy-based reactivity at all (because this module also includes deep Proxy helpers). You can still use only `signal/effect/computed` without touching Proxy APIs, but if your environment disallows `Proxy`, you must avoid those parts. (The core signal/effect system itself does not require Proxy.)

> Tip
> It’s completely valid to use this module in **“unopinionated mode”**: only `signal()`, `computed()`, `effect()`, `batch()`, `nextTick()`, and ignore the rest.

---

# **4. Mental Model Preview (How It Works At A High Level)**

At runtime, this engine behaves like:

1. **Consumers** (effects/computeds) run and read signals/computeds.
2. Each read creates an edge in a dependency graph:

   * The current consumer is registered in the signal/computed’s subscriber set. ✅ Confirmed tracking on read. 
3. When a signal changes:

   * subscribers are marked dirty / scheduled
   * work is enqueued into a **priority lane**
4. A cooperative scheduler drains lanes in slices and yields when needed.

✅ Confirmed: three lanes exist (`high`, `normal`, `low`), and scheduling uses a queue + microtask flush loop. 

### **Update Flow Diagram**

```txt
signal.set() / reactive proxy mutation
        │
        ▼
mark dependents:
- effects => _needsSchedule = true
- computeds => _dirty = true, then fanout to their dependents
        │
        ▼
scheduleTask(runner, lane)  [high | normal | low]
        │
        ▼
microtask: flushLoop()
  ├─ drain HIGH (bounded)
  ├─ slice NORMAL (time budget)
  ├─ slice LOW (time budget)
  └─ yield to rAF / idle if work remains
        │
        ▼
idle point:
  - plugin hook: onIdle()
  - resolve nextTick() waiters
```

This is not a “best effort” interpretation — the scheduler and `nextTick()` queue are explicit in code. 

---

# **5. Quick Start (Minimal, Copy/Paste Runnable)**

This quick start focuses on the **core primitives** you’ll use everywhere: `signal`, `computed`, `effect`, `batch`, and `nextTick`.

## **5.1 Minimal: A Signal + Effect**

```js
import { signal, effect, nextTick } from "./reactivity.js";

const count = signal(0);

const stop = effect(() => {
  console.log("count =", count());
});

// Schedule some updates
count.set(1);
count.set(2);

// Wait until the scheduler reaches idle (so the effect has time to run)
await nextTick();

stop(); // dispose the effect (unsubscribe + cleanup)
```

### What to expect

* `signal()` returns a **callable getter** (you read via `count()`). ✅ Confirmed. 
* Updates happen via `count.set(valueOrUpdaterFn)`. ✅ Confirmed. 
* Effects are **scheduled**, not run inline with `set()` (they run during scheduler flush). ✅ Confirmed scheduling loop exists. 

> Tip
> In scripts (Node/ESM, tests, CLI demos), use `await nextTick()` after mutations to ensure scheduled work completes before the process exits. ✅ Confirmed `nextTick()` resolves when idle. 

## **5.2 Derived State: `computed()`**

```js
import { signal, computed, effect, nextTick } from "./reactivity.js";

const price = signal(10);
const qty = signal(2);

const total = computed(() => price() * qty());

effect(() => {
  console.log("total =", total());
});

price.set(12);
await nextTick();
```

### Why this matters

* `computed()` subscribes to sources when evaluated, becomes dirty on upstream changes, then fans out to its dependents. ✅ Confirmed design.  *(computed scheduling + dependent fanout is implemented via `_subs` and `_runner`)*

---

# **6. The “Developer Ergonomics” You Get Out Of The Box**

Even though the engine is fine‑grained, it includes convenience layers you can opt into immediately:

## **6.1 “Ref-like” ergonomics (signals and computeds act like refs)**

Signals are callable, but they’re also decorated with:

* `.value` getter/setter
* `__v_isRef` / `__rn_isRef` flags (for compatibility helpers)
* internal `_node` pointer (non-enumerable)

✅ Confirmed decoration for signals. 

> Note
> This is intentionally “Vue-like” without breaking the existing “callable signal” contract.

## **6.2 Instrumentation: Plugins that can’t crash your app**

The plugin bus is a Set of plugin objects; each hook call is wrapped so **plugin errors are swallowed** and never break runtime execution. ✅ Confirmed. 

You install a plugin with `install(plugin)` and get an `uninstall()` function back. ✅ Confirmed. 

### Minimal plugin example

```js
import { install, signal } from "./reactivity.js";

const uninstall = install({
  onSignalSet({ node, next, forced }) {
    console.log("signal set:", node.name, next, forced === true);
  }
});

const count = signal(0, { name: "count" });
count.set(1);
count.trigger?.(); // force-notify (useful for mutable objects)

uninstall();
```

✅ Confirmed signal set hook payload and `trigger()` exist. 

---

# **7. Environment & Build Philosophy**

## **7.1 “Zero-dep” + small environment shims**

The module detects global capabilities safely and falls back when missing:

* `globalThis` / `window` / `global` selection
* `requestAnimationFrame` fallback to `setTimeout`
* `requestIdleCallback` optional usage
* `performance.now` fallback to `Date.now`
* `queueMicrotask` fallback to a Promise microtask

✅ Confirmed shims. 

## **7.2 Dev flag (no build step required)**

A dev flag is computed as:

1. Explicit `globalThis.__RAWNODE_DEV__` override, if present
2. Node `process.env.NODE_ENV !== "production"`, if present
3. Browser heuristic: `localhost / 127.0.0.1 / [::1]` => dev
4. Otherwise false

✅ Confirmed behavior. 

> Tip
> This is primarily used for dev-only warnings (example: Set identity mismatch with refs/signals).

---

# **8. Summary**

By the end of this chapter, you should be comfortable with the core identity of `reactivity.js`:

* It’s a **fine-grained reactive graph engine** (signals → computeds/effects).
* It schedules updates via a **cooperative, priority-aware scheduler**.
* It provides **debug/instrumentation hooks** via a safe plugin bus.
* It’s **ESM-first**, zero dependency, and safe to run in many JS environments due to guarded shims.

In the next chapter we’ll go from “preview” to “mechanics”: how the graph is built, how scheduling lanes work, how batching changes semantics, and how `nextTick()` is tied to scheduler-idle.

---

# 🎉 **CHAPTER 1 COMPLETE**

## **Reply: “Begin Chapter 2” to continue.**

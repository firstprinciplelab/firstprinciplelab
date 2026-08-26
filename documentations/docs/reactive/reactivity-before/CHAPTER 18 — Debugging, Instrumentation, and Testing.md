# **RawNode Reactive — `reactivity.js` Documentation**

## **CHAPTER 18 — Debugging, Instrumentation, and Testing**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **18.1 Purpose (What This Chapter Unlocks)**

`reactivity.js` is intentionally “small-core” and zero-build, but it still includes **serious observability hooks**:

* A **plugin bus** for tracing signals/effects/computeds, scheduler activity, idle points, and runtime errors. 
* A **dev-mode heuristic** (and explicit override) that enables targeted warnings (notably for **Set identity** surprises with refs/signals). 
* Practical test primitives like **`nextTick()`**, **`batch()`**, and **sync flush modes** via `effect(..., { sync:true })`, `watchEffect(..., { flush:"sync" })`, and `watch(..., { flush:"sync" })`. 

This chapter shows how to **instrument** and **test** RawNode Reactive without relying on framework-level wrappers.

---

# **18.2 Dev Mode and Diagnostic Warnings**

## **18.2.1 How `__DEV__` is decided**

✅ Confirmed: `reactivity.js` computes a `__DEV__` constant at module evaluation time using this priority order:

1. **Explicit override**: `globalThis.__RAWNODE_DEV__ = true|false`
2. **Node / bundler env**: `process.env.NODE_ENV !== "production"`
3. **Browser heuristic**: `location.hostname` is `localhost`, `127.0.0.1`, or `[::1]`
4. Otherwise defaults to `false` 

> Warning
> Because `__DEV__` is computed once during module evaluation, set `globalThis.__RAWNODE_DEV__` **before importing** `reactivity.js` if you want deterministic behavior in tests. 

### Example (force dev mode in tests)

```js
// Must run BEFORE importing the module
globalThis.__RAWNODE_DEV__ = true;

const { reactive, ref } = await import("./reactivity.js");
```

## **18.2.2 The Set “ref identity mismatch” warning**

In dev mode, the reactive Set instrumentation includes a **one-time warning per Set instance** when:

* `.has(value)` fails, but the Set contains a **ref/signal** that unwraps to `value`, or
* `.delete(value)` fails for the same reason.

This is a common “why is Set.has returning false?” moment for people coming from Vue/React, because Sets are identity-based collections. 

### Example: the pitfall (and how to fix it)

```js
import { reactive, ref, unref } from "./reactivity.js";

const s = reactive(new Set());

const n = ref(1);
s.add(n);

console.log(s.has(1)); // false (identity mismatch)
console.log(s.has(n)); // true

// Fix option A: store unwrapped values instead
const s2 = reactive(new Set());
s2.add(unref(n));
console.log(s2.has(1)); // true
```

> Tip
> If you *want* ergonomic “unwrap on iteration” for collections, keep the Set identity semantics intact and opt-in via `proxySetRefs(...)` / `proxyCollectionRefs(...)` (see the dedicated collection API chapters). The dev warning exists specifically because Set identity cannot be “fixed” safely. 

---

# **18.3 The Plugin Bus (Runtime Instrumentation API)**

## **18.3.1 Installing a plugin**

`install(plugin)` accepts either:

* a **plain object** plugin (added directly), or
* a **factory function** that receives a frozen “API shape” object and should **return an object plugin**.

It returns an **uninstall function** that removes the installed plugin object from the internal plugin set. ✅ Confirmed. 

### Hook surface (object plugin)

| Hook               | Called when                           | Payload                    |
| ------------------ | ------------------------------------- | -------------------------- |
| `onSignalCreate`   | a `signal()` is created               | `{ node }`                 |
| `onSignalSet`      | a signal is set (or forced-triggered) | `{ node, next, forced? }`  |
| `onEffectSchedule` | a task is enqueued into the scheduler | `{ task, lane }`           |
| `onEffectRun`      | an effect runner is about to execute  | `{ node }`                 |
| `onEffectDispose`  | an effect is disposed                 | `{ node }`                 |
| `onComputeStart`   | a computed starts evaluating          | `{ node }`                 |
| `onComputeEnd`     | a computed finishes evaluating        | `{ node }`                 |
| `onError`          | runtime error funnel emits            | `err` *(single argument)*  |
| `onIdle`           | scheduler becomes idle                | `{ at }`                   |

> Note
> ✅ Confirmed: plugin hooks are invoked with **a single payload argument** (`p[hook](payload)`). 
> `handleError(err, info)` currently calls `_call("onError", err, info)` but `_call` only accepts one payload argument, so plugins will receive the **error object** (not the `info` object) through `onError`. 

## **18.3.2 Plugin failures never break the runtime**

If a plugin hook throws, the runtime swallows it and (best-effort) calls the plugin’s own `onError(e, { hook, payload })` if present. ✅ Confirmed. 

---

# **18.4 Recipes: Real Instrumentation Plugins**

## **18.4.1 A minimal “trace everything” plugin**

```js
import { install } from "./reactivity.js";

const uninstall = install({
  onSignalCreate({ node }) {
    console.log("[sig:create]", node.name ?? "<anon>", node);
  },
  onSignalSet({ node, next, forced }) {
    console.log("[sig:set]", node.name ?? "<anon>", { next, forced: !!forced });
  },
  onComputeStart({ node }) {
    console.log("[cmp:start]", node.name ?? "<anon>");
  },
  onComputeEnd({ node }) {
    console.log("[cmp:end]", node.name ?? "<anon>");
  },
  onEffectRun({ node }) {
    console.log("[eff:run]", node.name ?? "<anon>", "prio:", node._priority);
  },
  onEffectDispose({ node }) {
    console.log("[eff:dispose]", node.name ?? "<anon>");
  },
  onEffectSchedule({ task, lane }) {
    console.log("[sched:enqueue]", { lane, queuedAt: task._queuedAt });
  },
  onIdle({ at }) {
    console.log("[sched:idle]", new Date(at).toISOString());
  },
  onError(err) {
    console.error("[reactivity:error]", err);
  },
});

// later
// uninstall();
```

This plugin is directly aligned with the hook payloads emitted by the engine. 

## **18.4.2 A profiler plugin (measure computed/effect runtime)**

```js
import { install } from "./reactivity.js";

const timings = new Map();

const uninstall = install({
  onComputeStart({ node }) {
    timings.set(node, performance.now());
  },
  onComputeEnd({ node }) {
    const t0 = timings.get(node);
    if (t0 != null) {
      const dt = performance.now() - t0;
      console.log("[cmp:time]", node.name ?? "<anon>", dt.toFixed(2), "ms");
      timings.delete(node);
    }
  },
  onEffectRun({ node }) {
    const t0 = performance.now();
    queueMicrotask(() => {
      const dt = performance.now() - t0;
      console.log("[eff:time]", node.name ?? "<anon>", dt.toFixed(2), "ms");
    });
  },
});
```

> Tip
> Use `onIdle` as a “frame boundary” to aggregate and print stats in batches, instead of logging per event (especially when many signals update). 

---

# **18.5 Error Handling: Where Exceptions Go (and How to Capture Them)**

## **18.5.1 The shared error funnel**

✅ Confirmed behavior:

1. The engine attempts `_call("onError", err, info)` (plugins receive `err`). 
2. If `info.onError` exists, it calls `info.onError(err)` and returns. 
3. Otherwise it logs `console.error("[rawnode-reactive] error", err)`. 

This funnel is used in multiple execution phases, including effect run and watch callbacks. 

## **18.5.2 Per-effect error handling**

`effect(fn, ..., { onError })` will forward errors to the shared funnel with `info.onError = opts.onError`. ✅ Confirmed. 

```js
import { effect, signal } from "./reactivity.js";

const count = signal(0);

effect(
  () => {
    if (count() > 2) throw new Error("Boom");
    console.log("count =", count());
  },
  null,
  {
    onError(err) {
      console.warn("Caught effect error:", err.message);
    },
  }
);

count.set(1);
count.set(2);
count.set(3); // handled by onError
```

## **18.5.3 Watch error handling**

`watch(..., { onError })` forwards exceptions thrown by your callback into the shared funnel, same pattern as effects. ✅ Confirmed. 

---

# **18.6 Inspecting Internals Safely (Without Devtools)**

RawNode Reactive intentionally stays lightweight, but it exposes several “best-effort” debug affordances.

## **18.6.1 `_node` non-enumerable escape hatch**

✅ Confirmed:

* `signal()` attaches `_node` to the returned callable getter. 
* `computed()` attaches `_node` to the returned callable getter. 
* `effect()` attaches `_node` to the returned disposer function. 

```js
import { signal, computed, effect } from "./reactivity.js";

const a = signal(1, { name: "a" });
const b = computed(() => a() * 2, null, { name: "b" });

const stop = effect(() => console.log("b =", b()), null, { name: "logB" });

// Introspect
console.log(a._node.kind, a._node.name); // "signal", "a"
console.log(b._node.kind, b._node.name); // "computed", "b"
console.log(stop._node.kind, stop._node.name); // "effect", "logB"

stop();
```

> Warning
> `_node` is intentionally non-enumerable and not treated as a stable public API guarantee. Use it for tooling, debugging, and test assertions—not for production logic. (It may evolve.) 

## **18.6.2 `inspect()` and `graphSnapshot()`**

The module includes exported dev helpers:

* `inspect(nodeLike)` returns a best-effort `{ type }` for a signal/computed/effect-like input.
* `graphSnapshot()` returns a structural placeholder snapshot message (weak tracking means no strong retention). ✅ Confirmed. 

> Note
> `graphSnapshot()` explicitly warns it’s not a full graph dump; deep inspection is intended to be built via plugins. 

---

# **18.7 Snapshot & Restore (Named Signals Registry)**

## **18.7.1 What is “named signal snapshotting”?

If you create a signal with `opts.name` (string), the signal getter is registered in a private global registry by that name. ✅ Confirmed. 

Then you can:

* `getActiveSignalsSnapshot()` → returns a plain object `{ [name]: value }` for all registered names
* `restoreSignals(snapshot)` → sets values back for any registry matches

✅ Confirmed. 

## **18.7.2 Example: capture + restore**

```js
import {
  signal,
  getActiveSignalsSnapshot,
  restoreSignals,
} from "./reactivity.js";

const theme = signal("light", { name: "theme" });
const locale = signal("en", { name: "locale" });

theme.set("dark");
locale.set("fr");

const snap = getActiveSignalsSnapshot();
console.log(snap); // { theme: "dark", locale: "fr" }

theme.set("light");
locale.set("en");

restoreSignals(snap);
console.log(theme(), locale()); // "dark", "fr"
```

> Tip
> This is a clean way to implement “time travel” debugging, basic persistence, or SSR → hydrate state transfer **as long as you control naming** and treat the snapshot as trusted data. 

> Warning
> Only signals created with `signal(..., { name: string })` participate. Anonymous signals (no name) won’t appear in snapshots. 

---

# **18.8 Deterministic Testing Patterns**

## **18.8.1 `nextTick()` — wait until the scheduler reaches idle**

✅ Confirmed behavior:

* If nothing is queued and not flushing, `nextTick()` resolves on the next microtask.
* Otherwise it queues your callback and resolves **after the scheduler becomes idle**, draining the internal nextTick queue when idle is detected. 

### Example: test an async effect

```js
import { signal, effect, nextTick } from "./reactivity.js";

const a = signal(0);
let seen = -1;

effect(() => {
  seen = a();
});

a.set(123);

// effect scheduling is async by default
await nextTick();

console.assert(seen === 123, "effect should have observed the update");
```

## **18.8.2 `batch(fn)` — collapse fanout and schedule once**

✅ Confirmed: inside `batch`, updates mark dependents into a batch queue, and after the outermost batch exits, the engine schedules nodes from `_BATCH_QUEUE` and flushes. 

```js
import { signal, effect, batch, nextTick } from "./reactivity.js";

const a = signal(0);
const b = signal(0);

let runs = 0;
effect(() => {
  // fine-grained tracking registers a() and b()
  a(); b();
  runs++;
});

await nextTick();
runs = 0;

batch(() => {
  a.set(1);
  b.set(1);
  a.set(2);
});

await nextTick();
console.assert(runs === 1, "should run once after batched updates");
```

## **18.8.3 Prefer “sync” modes when you need immediate assertions**

Effects can be forced to run immediately by creating them with `{ sync:true }`. ✅ Confirmed. 

Watches can also be made sync via `flush: "sync"` because `watchEffect` and `watch` translate flush→priority and `sync` to `effect(..., { sync })`. ✅ Confirmed. 

```js
import { signal, watchEffect } from "./reactivity.js";

const a = signal(0);
let log = [];

watchEffect(() => {
  log.push(a());
}, { flush: "sync" });

a.set(1);
a.set(2);

console.assert(log.join(",") === "0,1,2");
```

## **18.8.4 Testing “post” flush watchers**

✅ Confirmed: `watch(..., { flush:"post" })` runs the callback job via `nextTick(job)`. 

```js
import { signal, watch, nextTick } from "./reactivity.js";

const a = signal(0);
let called = false;

watch(a, () => { called = true; }, { flush: "post" });

a.set(1);
console.assert(called === false, "not yet (post flush)");
await nextTick();
console.assert(called === true, "after nextTick()");
```

## **18.8.5 Cleanup discipline in tests: `effectScope()` + `.stop()`**

When tests create many effects/watchers, isolate them in a scope and stop it at the end to avoid leaks across test cases. ✅ Confirmed. 

```js
import { effectScope, signal, effect, nextTick } from "./reactivity.js";

const scope = effectScope();

let seen = -1;

scope.run(() => {
  const s = signal(0);
  effect(() => { seen = s(); });
  s.set(42);
});

await nextTick();
console.assert(seen === 42);

// Cleanup everything created inside the scope
scope.stop();
```

---

# **18.9 Troubleshooting Matrix (Reactivity Debugging)**

| Symptom                                             | Likely cause                                                              | Fix / Best practice                                                                                         |
| --------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Effect doesn’t run after `signal.set()`             | You’re asserting before the scheduler flushes (async default)             | `await nextTick()` or create the effect with `{ sync:true }`.                                               |
| Watch callback doesn’t fire                         | `equals` says “no change”, or you didn’t actually read the watched source | Confirm you pass a valid `source` and adjust `equals` / use `deep:true` for nested structures.              |
| `flush:"post"` watch appears “late”                 | That’s intentional: post flush uses `nextTick(job)`                       | Use `flush:"sync"` for immediate runs, or `await nextTick()` in tests.                                      |
| You see `[rawnode-reactive] error` in console       | No `opts.onError` handler + no plugin handler handled it                  | Provide `{ onError(err) {} }` to `effect/watch` or install an `onError` plugin hook.                        |
| `Set.has(unref(ref))` is `false`                    | Set stores the ref/signal; you’re querying with unwrapped value           | Store unwrapped values, or query with the ref itself. In dev mode, you’ll get a one-time warning.           |
| Plugin crashes the app                              | Shouldn’t happen: plugin errors are isolated                              | Fix plugin code; runtime swallows plugin hook errors and optionally calls plugin’s own `onError(e, meta)`.  |
| Your profiler can’t tell which effect was scheduled | `onEffectSchedule` payload gives `{ task, lane }`, not node metadata      | Use `onEffectRun({ node })` for effect identity; treat schedule hook as a queue-level metric.               |
| Snapshot/restore misses some state                  | Only **named** signals are registered                                     | Create signals with `{ name: "..." }` if you want them in `getActiveSignalsSnapshot()`.                     |

---

# **18.10 Summary**

In `reactivity.js`, debugging and testing are first-class without bloating the runtime:

* **Dev mode** provides targeted warnings (notably Set identity pitfalls). 
* **Plugins** provide structured instrumentation for signals/effects/computeds, scheduler enqueueing, idle, and errors. 
* **Deterministic tests** rely on `nextTick()`, `batch()`, and sync flush options. 

---

🎉 **CHAPTER 18 COMPLETE**

Reply: **“Begin Chapter 19”** to continue.

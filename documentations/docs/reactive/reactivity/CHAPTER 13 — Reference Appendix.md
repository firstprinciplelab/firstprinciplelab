# **RawNode Reactive — `resources/assets/js/reactive/libs/reactivity.js` Documentation**

## **CHAPTER 13 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **13.1 Appendix Purpose**

This appendix is the **quick-reference, last-mile** companion to the rest of the `reactivity.js` documentation series.

It contains:

* A **glossary** for RawNode Reactive’s fine-grained engine
* A **plugin hook catalog** (names + payload shapes)
* **Internal shapes** (signals / effects / computeds) for debugging & tooling
* A **scheduler & priority cheat sheet**
* A **reactive proxy branding reference**
* The **interop naming map** (Solid-ish / Vue-ish / React-ish exports)
* Snapshot/restore notes for the **named signal registry**

Everything here is derived strictly from `resources/assets/js/reactive/libs/reactivity.js`.

---

# **13.2 Export Index**

This module exports **named ESM exports only** (no `export default`). ✅ Confirmed.

### **13.2.1 Full export list (alphabetical)**

```js
batch
computed
createContext
createEffect
createLifecycle
createMemo
createScheduler
createSignal
customRef
effect
effectScope
getActiveSignalsSnapshot
graphSnapshot
inspect
install
isProxy
isReactive
isReadonly
isRef
isShallow
isShallowRef
isSignal
markDirty
markRaw
memo
nextTick
onCleanup
onScopeDispose
peek
provide
proxyCollectionRefs
proxyMapRefs
proxyRefs
proxySetRefs
reactive
reactiveMapRefs
reactiveRefs
reactiveSetRefs
readonly
ref
restoreSignals
shallowReactive
shallowReactiveRefs
shallowReadonly
shallowRef
signal
startTransition
toRaw
toRef
toRefs
toValue
triggerRef
unref
untrack
use
useCallback
useContext
useEffect
useLayoutEffect
useMemo
useReducer
useRef
useState
useTransition
useTransitionState
watch
watchEffect
watchPostEffect
watchSyncEffect
```

> Note
> The file header comment mentions “IIFE/UMD wrapper follows at end”, but the file **ends after the hook exports** and contains **no wrapper** in this version. ✅ Confirmed.

---

# **13.3 Glossary**

### **Signal**

A **callable getter function** returned by `signal(initial, opts)`. Calling it reads the current value. It also has a `.set(next)` method to update the value and notify dependents.

* **Read**: `count()`
* **Write**: `count.set(123)` (or `count.value = 123` via ref-like accessor)
* **Force notify**: `count.trigger()` (useful for mutating objects in-place)

### **Effect**

A reactive computation created by `effect(fn, deps?, opts?)`.

* Tracks whatever signals/computeds are read during `fn()`
* Re-runs when those sources change
* Can return a cleanup function

`effect(...)` returns a **disposer function** you call to stop it.

### **Computed**

A cached derived value created by `computed(getterOrObject, deps?, opts?)`.

* Lazy evaluation: it runs when read, not necessarily immediately
* Marks itself dirty when sources change
* Notifies its subscribers (effects/other computeds)

### **Consumer**

An internal umbrella concept for “something that can subscribe to signals”:

* an **Effect node**
* a **Computed node**

### **Dependency Set**

Internally, signals store `subs: Set<Consumer>`.
Consumers store sets of those subscriber-sets so they can **unsubscribe fast** during reruns.

### **Batch**

`batch(fn)` delays downstream scheduling until the batch completes, then schedules affected nodes.

### **Transition**

`startTransition(fn)` temporarily marks new effects as **low priority** by default, and ensures the scheduler continues flushing low-lane work.

### **Tracking**

When tracking is enabled, reading a signal/computed registers it as a dependency of the current consumer.
`untrack(fn)` and `peek(sig)` temporarily disable tracking.

### **Reactive Proxy**

A Proxy returned by `reactive()`, `readonly()`, and shallow variants.
It tracks reads and triggers updates on writes, including correct-ish collection semantics for `Map` and `Set`.

---

# **13.4 Plugin Hook Reference**

`install(plugin)` registers plugins in a global Set, with **hard isolation**: plugin errors are swallowed and never allowed to break the runtime. ✅ Confirmed.

## **13.4.1 Installing plugins**

### Object plugin

```js
import { install } from "./reactivity.js";

const off = install({
  onSignalSet(payload) {
    console.log("signal set:", payload);
  }
});

// later
off();
```

### Factory plugin

A factory is called once at install time and should return an object with hook functions.

```js
const off = install(() => ({
  onIdle() { console.log("scheduler idle"); }
}));
```

> Important
> The factory receives a **frozen object** describing hook names, but it is not meant to be mutated (it is frozen). The “real” plugin must be returned as an object.

## **13.4.2 Hook catalog**

Hooks are invoked by name. If a plugin object has a function with that name, it is called with a single `payload` argument.

| Hook               | When it fires                        | Payload shape             | Notes                                            |
| ------------------ | ------------------------------------ | ------------------------- | ------------------------------------------------ |
| `onSignalCreate`   | When a signal is created             | `{ node }`                | Node is the internal signal node                 |
| `onSignalSet`      | When `.set()` or `.trigger()` runs   | `{ node, next, forced? }` | `forced: true` is used by `.trigger()`           |
| `onEffectSchedule` | When a task is queued                | `{ task, lane }`          | `lane` is numeric: `0` high, `1` normal, `2` low |
| `onEffectRun`      | Right before an effect function runs | `{ node }`                | Runs inside the effect runner                    |
| `onEffectDispose`  | When an effect disposer runs         | `{ node }`                | After cleanup + unsubscribe                      |
| `onComputeStart`   | Before computed evaluation           | `{ node }`                | Useful for profiling                             |
| `onComputeEnd`     | After computed evaluation            | `{ node }`                | Useful for profiling                             |
| `onIdle`           | When scheduler reaches idle          | `{ at }`                  | `at` is `Date.now()`                             |
| `onError`          | When runtime errors are funneled     | **`(err)` only**          | See below                                        |

## **13.4.3 Error handling semantics (important)**

### **A) Errors thrown inside plugin hooks**

If your plugin hook throws, the runtime catches it and (optionally) calls `plugin.onError(error, { hook, payload })`. ✅ Confirmed.

```js
install({
  onSignalSet() {
    throw new Error("plugin broke");
  },
  onError(err, ctx) {
    console.warn("plugin error:", err, ctx.hook, ctx.payload);
  }
});
```

### **B) Errors thrown by reactive computations**

Errors thrown by effects/computeds/nextTick are funneled through the runtime’s error handler.

* The engine attempts to call plugin hook `onError(...)`.
* In this implementation, `onError` receives **only the thrown error object** (not the extended info object), because hook dispatch passes a single payload argument. ✅ Confirmed.

> Tip
> If you need richer context (phase/task/node), prefer `onEffectRun`, `onComputeStart`, etc., and correlate via your own instrumentation.

---

# **13.5 Internal Shapes**

This engine intentionally exposes **some internals** as non-enumerable properties to enable tooling, while keeping the primary runtime contract ergonomic.

> Warning
> Treat everything in this section as **debug/tooling surface**, not business logic surface. Internal shapes may evolve.

## **13.5.1 Signal getter shape**

A signal is a callable function:

```js
const count = signal(0);

count();           // read
count.set(1);      // write
count.trigger();   // force notify
count.value;       // read (ref-like)
count.value = 2;   // write (ref-like)
```

**Notable internal fields:**

* `count._node` is defined (non-enumerable) and points at the internal signal node. ✅ Confirmed.
* `count.__v_isRef === true` and `count.__rn_isRef === true` (ref branding). ✅ Confirmed.

**Internal node (approximate)**

```js
{
  kind: "signal",
  name: string | undefined,
  value: any,
  subs: Set<Consumer>,
  equals: (a, b) => boolean
}
```

## **13.5.2 Effect disposer shape**

`effect(fn, ...)` returns a disposer function:

```js
const stop = effect(() => {
  console.log("count:", count());
});

stop(); // cleanup + unsubscribe
```

**Notable internal field:**

* `stop._node` exists (non-enumerable) and contains the internal effect node. ✅ Confirmed.

**Internal node (approximate)**

```js
{
  kind: "effect",
  name: string | undefined,
  _deps: Set<Set<Consumer>>,
  _cleanup: null | (() => void),
  _scheduled: boolean,
  _needsSchedule: boolean,
  _priority: "high" | "normal" | "low",
  _sync: boolean,
  _runner: () => void
}
```

## **13.5.3 Computed getter shape**

A computed is also a callable function:

```js
const doubled = computed(() => count() * 2);

doubled();       // read
doubled.value;   // ref-like read
doubled.stop();  // manual disposal
```

Writable computed (Vue-style signature):

```js
const n = signal(1);

const plusOne = computed({
  get: () => n() + 1,
  set: (v) => n.set(v - 1)
});

plusOne.set(10);  // writes through
plusOne.value = 10;
```

**Notable internal fields:**

* `computedGetter._node` exists (non-enumerable). ✅ Confirmed
* `computedGetter._isComputed === true` (branding) ✅ Confirmed
* `computedGetter.stop()` is exposed ✅ Confirmed

**Internal node (approximate)**

```js
{
  kind: "computed",
  name: string | undefined,
  _isComputed: true,
  _dirty: boolean,
  _value: any,
  _sources: Set<Set<Consumer>>,
  _subs: Set<Consumer>,
  _keepAlive: boolean,
  _stopped: boolean,
  _runner: () => void
}
```

---

# **13.6 Scheduler & Priority Cheat Sheet**

The scheduler is cooperative and lane-based, with three priorities. ✅ Confirmed.

## **13.6.1 Priority levels**

| Priority string | Lane | Meaning                                                                     |
| --------------- | ---- | --------------------------------------------------------------------------- |
| `"high"`        | `0`  | Runs first; drained without time budget (but bounded by max-runs per slice) |
| `"normal"`      | `1`  | Time-sliced with budget                                                     |
| `"low"`         | `2`  | Runs when time remains; yields more aggressively                            |

## **13.6.2 Where priorities come from**

* `effect(..., { priority })` sets explicit priority. ✅ Confirmed
* If you create effects inside `startTransition(...)`, default effect priority becomes `"low"`. ✅ Confirmed
* `watchEffect()` / `watch()` map Vue-like `flush` to priority:

  * `flush: "pre"` → `"high"`
  * `flush: "post"` → `"low"`
  * otherwise `"normal"` ✅ Confirmed
* `useEffect(fn)` (no deps array) defaults to `"low"` priority ✅ Confirmed
* `useLayoutEffect(fn)` (no deps array) defaults to sync + `"high"` priority ✅ Confirmed

## **13.6.3 Idle semantics and `nextTick()`**

`nextTick(fn?)` resolves when:

* the scheduler becomes **idle** (queues drained), or
* immediately on next microtask if nothing is queued and not currently flushing. ✅ Confirmed

This makes `nextTick` a safe way to schedule “after reactive work settles” behavior.

---

# **13.7 Reactive Proxy Branding & Flags**

Reactive proxies provide a few **string-key** branding flags for introspection. ✅ Confirmed.

## **13.7.1 Branding flags you can read**

| Property             | Meaning                                       |
| -------------------- | --------------------------------------------- |
| `proxy.__isReactive` | `true` for `reactive()` / `shallowReactive()` |
| `proxy.__isReadonly` | `true` for `readonly()` / `shallowReadonly()` |
| `proxy.__isProxy`    | `true` for any of the above                   |
| `proxy.__isShallow`  | `true` for shallow variants                   |
| `proxy.__raw`        | underlying raw target object                  |

> Tip
> Prefer `toRaw(proxy)` rather than depending on `.__raw` in application code.

## **13.7.2 Read/write behavior highlights**

### Ref unwrapping rules (Vue-parity inspired)

* Reactive object properties unwrap refs/signals **on read** (so `state.count` can return a primitive).
* Reactive arrays do **not** unwrap refs at numeric indices. ✅ Confirmed.

### Write-through for refs

When assigning to an existing ref property on a reactive object:

```js
state.someRefProp = 123;
```

…this writes through to `someRefProp.value` (or `someRefProp.set(123)`), instead of replacing the ref — except for numeric array indices. ✅ Confirmed.

### Collection tracking rules (Map/Set)

* `map.keys()` uses a separate iteration dependency so that value-only updates don’t re-trigger key iteration observers. ✅ Confirmed
* `Map.clear()` triggers a special “clear key” so watchers on specific keys can react without fanning out every key. ✅ Confirmed
* `Set.has()` / `Set.delete()` include a dev-only warning about ref identity mismatches. ✅ Confirmed

---

# **13.8 Named Signal Registry, Snapshot & Restore**

This engine supports a **global signal registry** keyed by `opts.name` (string) passed to `signal(...)`. ✅ Confirmed.

## **13.8.1 Registering a signal name**

```js
const theme = signal("light", { name: "theme" });
const count = signal(0, { name: "count" });
```

Only signals created with a `name` are registered.

## **13.8.2 Snapshot active named signals**

```js
import { getActiveSignalsSnapshot } from "./reactivity.js";

const snap = getActiveSignalsSnapshot();
// => { theme: "light", count: 0, ... }
```

## **13.8.3 Restore from snapshot**

```js
import { restoreSignals } from "./reactivity.js";

restoreSignals({ theme: "dark", count: 10 });
```

### Limitations (by design)

* Only **named signals** participate. ✅ Confirmed
* Computeds/effects are not snapshotted.
* If a name is not found in the registry, it is ignored.
* Restore uses `.set(v)` (so normal downstream scheduling applies).

---

# **13.9 Interop Naming Map**

This module intentionally provides “familiar” names across ecosystems.

## **13.9.1 Solid-ish aliases**

| Familiar name  | RawNode Reactive export |
| -------------- | ----------------------- |
| `createSignal` | `signal`                |
| `createEffect` | `effect`                |
| `createMemo`   | `memo`                  |

## **13.9.2 Vue-ish utilities**

| Vue-ish            | RawNode Reactive export      |
| ------------------ | ---------------------------- |
| `ref`              | `ref` (callable ref)         |
| `shallowRef`       | `shallowRef`                 |
| `computed`         | `computed`                   |
| `watchEffect`      | `watchEffect`                |
| `watch`            | `watch`                      |
| `toRef` / `toRefs` | `toRef` / `toRefs`           |
| `unref`            | `unref`                      |
| `toValue`          | `toValue` (alias of `unref`) |
| `proxyRefs`        | `proxyRefs`                  |

> Note
> In this engine, “refs” are still **callable functions** (not `{ value }` objects), but they also expose `.value` for Vue ergonomics. ✅ Confirmed.

## **13.9.3 React-ish conveniences**

| React-ish            | RawNode Reactive export                          |
| -------------------- | ------------------------------------------------ |
| `useState`           | `useState`                                       |
| `useReducer`         | `useReducer`                                     |
| `useRef`             | `useRef` (non-reactive box `{ current }`)        |
| `useMemo`            | `useMemo` (computed-backed)                      |
| `useCallback`        | `useCallback`                                    |
| `useEffect`          | `useEffect` (either watch-based or effect-based) |
| `useLayoutEffect`    | `useLayoutEffect`                                |
| `useTransition`      | `useTransition`                                  |
| `useTransitionState` | `useTransitionState`                             |

---

# **13.10 Debug & Tooling Helpers**

## **13.10.1 `inspect(nodeLike)`**

Returns a best-effort info object:

* If passed a signal getter: `{ type: "signal" }`
* If passed a computed getter: `{ type: "computed" }`
* If passed an effect node-like: `{ type: "effect" }` ✅ Confirmed

```js
const s = signal(1);
console.log(inspect(s)); // { type: "signal" }
```

## **13.10.2 `graphSnapshot()`**

Currently returns a lightweight placeholder object noting that graph registries are weak-tracked and plugins are recommended for deep inspection. ✅ Confirmed.

## **13.10.3 `markDirty(nodeLike)`**

A best-effort “poke” that schedules a flush microtask. It does not directly mutate nodes (and does not guarantee a recomputation on its own). ✅ Confirmed.

---

# **13.11 Summary**

You now have the full appendix-level reference for `reactivity.js`:

* The full export surface (no default export)
* Plugin hook names, payloads, and error semantics
* Internal shapes for signals/effects/computeds (tooling-grade)
* Scheduler lanes & priority rules
* Reactive proxy flags & ref-unwrapping behaviors
* Snapshot/restore support for named signals
* Solid/Vue/React naming maps for onboarding and compatibility

---

# 🎉 **CHAPTER 13 COMPLETE**

Reply: **“Begin Chapter 14”** if you want an optional addendum: **a categorized export index + upgrade/diff checklist for maintaining API stability across releases.**

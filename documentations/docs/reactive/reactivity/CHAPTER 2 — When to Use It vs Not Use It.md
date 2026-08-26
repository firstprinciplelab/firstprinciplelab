# **RawNode Reactive — `resources/assets/js/reactive/libs/reactivity.js` Documentation**

## **CHAPTER 2 — When to Use It vs Not Use It**

*(Production-Grade, Enterprise-Level Documentation)*

---



> Note
> **Scope lock:** This documentation chapter covers **only** `resources/assets/js/reactive/libs/reactivity.js` (the fine‑grained reactivity engine + scheduler + proxy/reactivity helpers). It does **not** document any other RawNode Reactive modules.

---

# **1. What This Module Is “For” (Decision Framing)**

`reactivity.js` is the **zero-dependency, fine‑grained reactivity runtime** for RawNode Reactive: signals, effects, computed/memos, a cooperative priority-aware scheduler, and a Vue-grade reactive Proxy layer (including Map/Set instrumentation). ✅ Confirmed

It also includes a **compatibility layer** that exposes familiar APIs (Vue-ish: `ref`, `watch`, `toRefs`; Solid-ish aliases: `createSignal`; React-ish hooks: `useState`, `useEffect`, `useTransition`) — without changing the core engine model. ✅ Confirmed

---

# **2. Use It When**

## **2.1 You want *fine‑grained* updates (not “rerender everything”)**

If your UI or state logic benefits from **targeted updates** (only the computations/effects that read a value should run when it changes), use:

* `signal()` for primitive-ish state
* `computed()` / `memo()` for derived state
* `effect()` / `watchEffect()` / `watch()` for side effects

This module tracks dependencies when a consumer runs, then notifies only those consumers. ✅ Confirmed

Example scenario: incremental UI counters, toggles, derived labels, or “bind to DOM” systems that don’t rely on full component rerenders.

```js
import { signal, computed, effect } from "./reactivity.js";

const count = signal(0);
const doubled = computed(() => count() * 2);

effect(() => {
  console.log("count:", count(), "doubled:", doubled());
});

count.set(1); // only dependents of count recompute
```

✅ Confirmed: `signal()` registers dependencies on read and schedules dependents on set.

---

## **2.2 You need scheduling control (high/normal/low priority + “idle-ish” flushing)**

If you care about **responsiveness under load** (lots of updates, large reactive graphs), this engine includes:

* priority lanes: `high`, `normal`, `low`
* time slicing for normal/low work
* yielding via `requestIdleCallback` (when available) or `requestAnimationFrame` fallback
* “idle notification” hooks (plugin bus) and a Vue-like `nextTick()` that resolves after the system becomes idle

✅ Confirmed: lane draining strategy + yielding behavior and `nextTick()` idle semantics.

Use cases:

* performing expensive derived computations without blocking input
* deferring low-priority UI updates (transitions, optimistic UI settles)
* batching multiple state writes

> Tip
> For “update now vs later” ergonomics, prefer `startTransition(() => { ... })` for low-priority work. Effects created during a transition default to `low` priority unless you override `opts.priority`. ✅ Confirmed

---

## **2.3 You want Vue-like reactive objects (Proxy-based state ergonomics)**

If you prefer `state.user.name` style access, use:

* `reactive()` for deep reactive objects/arrays (plain objects & arrays)
* `shallowReactive()` when you want only root-level tracking
* `readonly()` / `shallowReadonly()` when you want read-only views

This engine tracks property reads and triggers dependents on sets/deletes/iteration. ✅ Confirmed

### Ref unwrapping ergonomics (Vue parity)

Reactive object reads **unwrap refs** automatically *except* array numeric indices. ✅ Confirmed

This makes the common case pleasant:

```js
import { reactive, ref } from "./reactivity.js";

const state = reactive({
  user: { name: "Ada" },
  age: ref(13),
});

console.log(state.age); // unwrapped to the underlying value (not the ref object)
state.age = 14;         // writes through to ref.value (doesn't replace the ref)
```

✅ Confirmed: write-through assignment into refs on reactive objects (except arrays at numeric indices).

---

## **2.4 You use Map/Set and want them to be reactive (brand-safe instrumentation)**

If your state uses `Map` / `Set`, `reactivity.js` provides **collection proxies** that preserve brand checks while tracking access and triggering effects on mutation. ✅ Confirmed

Use cases:

* reactive caches (`Map`)
* membership sets (`Set`)
* keyed stores that must preserve insertion semantics

---

## **2.5 You want *scope-based cleanup* (component / route subtree lifetimes)**

If you need deterministic teardown of many disposables (effects, computed stops, watchers), use:

* `effectScope()` to create a scope
* `onScopeDispose()` to register scope cleanups

Scopes stop disposables in reverse order (Vue-like). ✅ Confirmed

---

## **2.6 You want “familiar” APIs while still using the same engine**

If you’re onboarding developers used to Vue/React, this file intentionally includes compatibility APIs:

* Vue-like: `ref`, `shallowRef`, `watch`, `watchEffect`, `toRef`, `toRefs`, `customRef`, `triggerRef`
* React-like (not React): `useState`, `useReducer`, `useEffect`, `useLayoutEffect`, `useMemo`, `useCallback`, `useTransition`

✅ Confirmed: compatibility exports and semantics are in this module.

Use this when “DX continuity” matters and you want fewer mental-model jumps.

---

# **3. Don’t Use It When (Or Use a Different Surface)**

## **3.1 You cannot rely on `Proxy`**

The reactive object system depends on JavaScript `Proxy`. If you’re targeting environments without Proxy support, you should not use `reactive()`/`readonly()` and should stick to `signal()` + plain objects (or a different strategy). ✅ Confirmed: reactive layer is Proxy-based throughout.

---

## **3.2 You expect *all* objects to become reactive**

This engine intentionally **does not proxy exotic objects** (Date/RegExp/etc). It only deep-proxies **plain objects and arrays**, and instruments `Map`/`Set` explicitly. ✅ Confirmed

So don’t expect:

```js
reactive(new Date()) // => returns the original Date, not a proxied version
```

---

## **3.3 You store refs/signals inside Sets and expect value-based semantics**

Sets are identity collections. This module even includes a dev-only warning because this pitfall is so common:

* `set.add(ref(1))` then `set.has(1)` is false (identity mismatch)

✅ Confirmed: dev warning is specifically about Set identity surprises with refs/signals.

> Warning
> If you want value-based membership semantics, store **unwrapped values** in the `Set` (e.g., `unref(ref)`), or store refs and always query by the same identity. The engine can warn, but it cannot change how Sets work. ✅ Confirmed

---

## **3.4 You need “readonly means throw on write” behavior**

In this engine, writing to a readonly proxy is **silently ignored** (it returns `true` from traps, preventing strict-mode errors from bubbling). ✅ Confirmed: `set` and `deleteProperty` return early for readonly proxies

If you want “hard readonly” (throw on write), you’ll need an additional guard layer at the app boundary.

---

# **4. Decision Matrix (Fast Picks)**

| What you’re building                              | Reach for                                     | Why                                                        | Notes                                                            |                                |                                    |
| ------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------ | ---------------------------------- |
| Single value state (number/string/boolean)        | `signal()`                                    | Minimal, explicit, dependency tracked on reads             | Default equality is strict `===` unless `opts.equals` provided ✅ |                                |                                    |
| Derived state                                     | `computed()` or `memo()`                      | Cached derivations; marks dirty on source changes          | Computed detaches from sources if unused unless `keepAlive` ✅    |                                |                                    |
| Side effects that track reads                     | `effect()`                                    | Re-runs when dependencies change                           | Supports cleanup via return function ✅                           |                                |                                    |
| Side effects with Vue-like `flush` semantics      | `watchEffect()` / `watch()`                   | `flush: "pre"                                              | "post"                                                           | "sync"` sets priority + timing | `flush:"post"` uses `nextTick()` ✅ |
| Object/array state with ergonomic property access | `reactive()`                                  | Per-key tracking + ref unwrapping                          | Doesn’t proxy exotic objects ✅                                   |                                |                                    |
| You want no deep conversion                       | `shallowReactive()`                           | Root-only tracking                                         | Also disables auto-unwrapping ✅                                  |                                |                                    |
| You need read-only view for consumers             | `readonly()` / `shallowReadonly()`            | Prevents writes (silently ignored)                         | Readonly still tracks reads ✅                                    |                                |                                    |
| Map/Set state                                     | `reactive(new Map())` / `reactive(new Set())` | Brand-safe collection instrumentation                      | Keys iteration is tracked separately for Maps ✅                  |                                |                                    |
| You *want* collection values to auto-unwrap refs  | `proxyMapRefs()` / `proxySetRefs()`           | Optional opt-in ergonomics                                 | This is intentionally *not* default behavior 🧪✅                 |                                |                                    |
| Large update bursts                               | `batch(() => { ... })`                        | Defers scheduling until batch completes                    | Schedules touched nodes after batch exit ✅                       |                                |                                    |
| “Update later” UX                                 | `startTransition(() => { ... })`              | Marks default effect priority as low during the transition | Flushes low-lane work afterward ✅                                |                                |                                    |
| Grouped teardown lifetime                         | `effectScope()`                               | Stops all tracked disposables + scope cleanups             | Reverse-order disposal ✅                                         |                                |                                    |

---

# **5. Anti‑Patterns & Gotchas (Read Before Shipping)**

## **5.1 Mutating objects inside a `signal()` without notifying dependents**

Signals compare by `opts.equals` (default `===`). If you store an object and mutate it in place, dependents will **not** rerun unless you call `set()` with a non-equal value or explicitly force-notify. ✅ Confirmed

Use either:

* `reactive(object)` (preferred for deep mutation), or
* `sig.trigger()` to force notification for mutable objects. ✅ Confirmed

---

## **5.2 Assuming arrays unwrap refs at numeric indices**

Reactive objects unwrap refs by default — **arrays do not unwrap** at numeric indices. ✅ Confirmed

If you store refs inside arrays, expect `arr[0]` to still be the ref (not the raw value).

---

## **5.3 Treating readonly as a security boundary**

`readonly()` is an ergonomics boundary (prevents accidental writes), not a hard security boundary; writes are ignored rather than throwing. ✅ Confirmed

If you need enforcement, enforce at API boundaries (validate inputs, freeze raw objects, etc.).

---

## **5.4 Deep watching huge trees**

`watch(..., { deep:true })` performs a full traversal (objects, arrays, Map/Set). This is convenient but can be expensive for large graphs. ✅ Confirmed

Prefer:

* watching specific keys, or
* computed selectors, or
* `watch(() => state.some.deep.path, ...)`

---

# **6. Summary**

Use `reactivity.js` directly when you need a **core, framework-level reactive runtime**:

* fine-grained dependency tracking (`signal`, `computed`, `effect`)
* scheduling control (priority lanes, microtask/rAF/idle yielding, `nextTick`)
* Vue-grade proxy state (`reactive`, Map/Set instrumentation, ref unwrapping rules)
* lifecycle grouping (`effectScope`)
* compatibility ergonomics (Vue-ish + React-ish API surfaces)

All of the above behaviors are implemented inside this single module and are ✅ confirmed by the source. ✅

---

Reply: **“Begin Chapter 3”** to continue.

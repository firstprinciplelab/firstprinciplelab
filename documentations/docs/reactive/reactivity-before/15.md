# **RawNode Reactive — `resources/assets/js/reactive/libs/reactivity.js` Documentation**

## **CHAPTER 15 — Vue/React Compatibility Layer (Refs, Watchers, and Hook-Shaped Helpers)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **15.1 Purpose**

This module contains a **Vue-like + React-like compatibility layer** that is **additive** (it does not replace the core primitives) and exists to make RawNode Reactive feel familiar if you’re coming from Vue 3 / Solid / React mental models. 

In this chapter you’ll learn how to use:

* “Ref”-shaped values (`ref`, `shallowRef`, `customRef`, `triggerRef`)
* Ref utilities (`isRef`, `unref`, `toValue`)
* Object-to-ref adapters (`toRef`, `toRefs`)
* Vue-like watchers (`watchEffect`, `watch`, `watchPostEffect`, `watchSyncEffect`)
* React-ish hooks (`useState`, `useReducer`, `useMemo`, `useEffect`, `useTransition`, …) — **not React**, just familiar shapes 

> Note
> Everything here is implemented **inside `reactivity.js`** as wrappers around the same fine‑grained engine (signals/effects/computeds + scheduler). Nothing in this chapter requires DOM APIs.

---

# **15.2 API Surface in This Chapter**

| Export                                          | Type     | Purpose                                                                 | Status       |              |
| ----------------------------------------------- | -------- | ----------------------------------------------------------------------- | ------------ | ------------ |
| `createSignal`                                  | alias    | Alias of `signal` (Solid-ish naming)                                    | ✅ Confirmed  |              |
| `createEffect`                                  | alias    | Alias of `effect`                                                       | ✅ Confirmed  |              |
| `createMemo`                                    | alias    | Alias of `memo`                                                         | ✅ Confirmed  |              |
| `isSignal(v)`                                   | function | Detect callable signals (`function` with `.set`)                        | ✅ Confirmed  |              |
| `isRef(v)`                                      | function | Detect “ref-like” values (callable or object shape)                     | ✅ Confirmed  |              |
| `unref(v)`                                      | function | Unwrap a ref-like value to its raw value                                | ✅ Confirmed  |              |
| `toValue`                                       | alias    | Alias of `unref`                                                        | ✅ Confirmed  |              |
| `ref(value, opts?)`                             | function | Vue-like ref (callable + `.value`), auto-reactivates objects            | ✅ Confirmed  |              |
| `shallowRef(value, opts?)`                      | function | Ref that does **not** deep-reactivize assigned objects                  | ✅ Confirmed  |              |
| `customRef(factory)`                            | function | Vue-compatible custom ref (explicit track/trigger)                      | ✅ Confirmed  |              |
| `triggerRef(r)`                                 | function | Force-trigger a ref/signal that exposes `.trigger()`                    | ✅ Confirmed  |              |
| `toRef(obj, key, defaultValue?)`                | function | Create a ref-like wrapper around `obj[key]`                             | ✅ Confirmed  |              |
| `toRefs(obj)`                                   | function | Convert every key in `obj` into a `toRef(obj, key)` map                 | ✅ Confirmed  |              |
| `watchEffect(fn, opts?)`                        | function | Vue-like reactive effect with cleanup argument                          | ✅ Confirmed  |              |
| `watch(source, cb, opts?)`                      | function | Vue-like watch with deep traversal + invalidation                       | ✅ Confirmed  |              |
| `watchPostEffect(fn, opts?)`                    | function | `watchEffect` with `{ flush: "post" }`                                  | ✅ Confirmed  |              |
| `watchSyncEffect(fn, opts?)`                    | function | `watchEffect` with `{ flush: "sync" }`                                  | ✅ Confirmed  |              |
| `useState(initial, opts?)`                      | function | React-ish `[stateSignal, setState]`                                     | ✅ Confirmed  |              |
| `useReducer(reducer, initialArg, init?, opts?)` | function | React-ish `[stateSignal, dispatch]`                                     | ✅ Confirmed  |              |
| `useRef(initialValue)`                          | function | React-ish stable box `{ current }` (NOT reactive)                       | ✅ Confirmed  |              |
| `useMemo(factory, deps?, opts?)`                | function | Memo via `computed`, deps are explicitly read                           | ✅ Confirmed  |              |
| `useCallback(fn, deps?, opts?)`                 | function | `useMemo(() => fn, deps)`                                               | ✅ Confirmed  |              |
| `useEffect(fn, deps?, opts?)`                   | function | React-ish effect: deps-array watch OR fine-grained low priority effect  | ✅ Confirmed  |              |
| `useLayoutEffect(fn, deps?, opts?)`             | function | Like `useEffect`, but sync/high                                         | ✅ Confirmed  |              |
| `useTransition()`                               | function | Returns `[pendingSignal, start(fn)]` (pending clears on scheduler idle) | ✅ Confirmed  |              |
| `useTransitionState()`                          | function | Returns `[stateSignal, start(fn)]` with `"idle"                         | "pending"`   | ✅ Confirmed  |

---

# **15.3 Mental Model**

All APIs here build on the same primitives:

* **Refs** are just **signals** with Vue-like ergonomics (callable + `.value`), and sometimes extra wrapper behavior (auto-reactivize assigned objects, etc.). 
* **Watchers** are built on top of `effect(...)`, and optionally defer callbacks via `nextTick()` (which runs after the scheduler reaches idle). 
* **React-ish hooks** are convenience wrappers around `signal`, `computed`, `watch`, `effect`, and `startTransition`. 

### ASCII flow: `watch(...)`

```txt
watch(source, cb, opts)
  └─ effect(() => {
       v = getValue()           // tracks reads
       if (deep) traverse(v)    // tracks nested reads
       if (changed) runCb(v, oldValue)
     }, { priority, sync })

runCb(newVal, prevVal)
  ├─ cleanup()                  // invalidation cleanup (if any)
  ├─ cb(newVal, prevVal, onInvalidate)   // executed untracked
  └─ if flush==="post" → nextTick(job)   // waits for scheduler idle
```

Key details are explicit in code:

* `cb(...)` is executed inside `untrack(...)` to avoid accidental dependency capture. 
* `flush: "post"` defers via `nextTick(job)`. 

---

# **15.4 Type Guards & Unwrapping (`isSignal`, `isRef`, `unref`, `toValue`)**

## **15.4.1 `isSignal(v)`**

### Signature

```js
isSignal(v) => boolean
```

### Behavior

Returns `true` if `v` is a function and has a `.set` function — i.e. the “callable signal” shape. 

### Example

```js
import { signal, isSignal } from "./reactivity.js";

const count = signal(0);

console.log(isSignal(count));      // true
console.log(isSignal(() => 123));  // false
```

## **15.4.2 `isRef(v)`**

### Signature

```js
isRef(v) => boolean
```

### Behavior (exact)

* For **functions**, returns true if any of these are true:

  * `__v_isRef === true` or `__rn_isRef === true`
  * `_isComputed === true`
  * `isSignal(v) === true` 
* For **objects**, returns true if:

  * `__v_isRef === true` or `__rn_isRef === true`
  * OR the object has an own property named `"value"` 

> Warning
> `isRef({ value: 123 })` will return `true` because the object has an own `"value"` property. That is intentional per the implementation. 

### Example

```js
import { isRef, ref } from "./reactivity.js";

console.log(isRef(ref(1)));         // true
console.log(isRef({ value: 123 })); // true (by design)
console.log(isRef({}));             // false
```

## **15.4.3 `unref(v)` / `toValue(v)`**

### Signature

```js
unref(v) => any
toValue === unref
```

### Behavior (exact)

* If `v` is a **function** and `isRef(v)` is true → returns `v()` (calls it)
* If `v` is an **object** and `isRef(v)` is true → returns `v.value`
* Otherwise returns `v` unchanged 

### Example

```js
import { ref, unref, toValue } from "./reactivity.js";

const n = ref(10);

console.log(unref(n));      // 10
console.log(toValue(n));    // 10
console.log(unref(123));    // 123
```

---

# **15.5 Vue-Like Refs (`ref`, `shallowRef`, `customRef`, `triggerRef`)**

## **15.5.1 `ref(value, opts?)`**

### Signature

```js
ref(value, opts?) => RefLikeCallable
```

### What you get back

A callable function that:

* returns the current value when called
* has `.value` getter/setter
* has `.set(next)` setter
* is flagged as ref-like via `__v_isRef` and `__rn_isRef` 

### Object auto-reactivity (important)

* If the initial `value` is an object, `ref(...)` wraps it with `reactive(value)` immediately. 
* When setting a new value, if the assigned value is an object, it is wrapped with `reactive(...)` before storing (deep). 

### Default equality semantics

`ref` uses `_refOpts(opts)` which defaults `equals` to `Object.is` unless you provided `opts.equals`. 

#### Options

| Option   | Type                        |     Default | Meaning                                      | Notes                                                                   |
| -------- | --------------------------- | ----------: | -------------------------------------------- | ----------------------------------------------------------------------- |
| `equals` | `(a:any, b:any) => boolean` | `Object.is` | Equality check used by the underlying signal | Only applied if you pass it; otherwise the wrapper injects `Object.is`  |

### Example: callable + `.value`

```js
import { ref, watchEffect } from "./reactivity.js";

const count = ref(0);

watchEffect(() => {
  console.log("count =", count());      // callable style
  console.log("count =", count.value);  // Vue-like style
});

count.value = 1;
count.set(2);
```

### Example: object auto-reactivizes

```js
import { ref, watchEffect } from "./reactivity.js";

const user = ref({ name: "Ada" }); // becomes reactive(object) internally :contentReference[oaicite:46]{index=46}

watchEffect(() => {
  // Because user.value is reactive, nested reads can be tracked by the proxy system.
  console.log("name:", user.value.name);
});

user.value.name = "Grace"; // triggers watchEffect via reactive proxy semantics
```

## **15.5.2 `shallowRef(value, opts?)`**

### Signature

```js
shallowRef(value, opts?) => RefLikeCallable
```

### Behavior

A `shallowRef` is just a signal decorated as a ref-like value; it does **not** wrap assigned objects with `reactive(...)`. 

### Example: shallow means “nested mutations don’t notify”

```js
import { shallowRef, watchEffect, triggerRef } from "./reactivity.js";

const state = shallowRef({ clicks: 0 });

watchEffect(() => {
  // This tracks `state.value` (the ref), but not `clicks` deeply.
  console.log("clicks:", state.value.clicks);
});

state.value.clicks++;   // does NOT necessarily retrigger (plain object mutation)
triggerRef(state);      // forces notification if you mutated in place :contentReference[oaicite:48]{index=48}
state.value = { clicks: 1 }; // assignment retriggers (ref value changed)
```

> Tip
> Use `shallowRef` when you intentionally manage nested mutation yourself (e.g., external libs, large objects, caches), and use `triggerRef(...)` as the explicit “invalidate” button.

## **15.5.3 `customRef(factory)`**

### Signature

```js
customRef((track, trigger) => ({ get?, set? })) => RefLikeCallable
```

### Behavior (exact)

* If `factory` is not a function, it falls back to `ref(undefined)`. 
* Internally creates a dependency signal `dep = signal(0)`

  * `track()` reads it
  * `trigger()` increments it 
* `read()` always calls `track()` then returns `get()` 
* `read.set(next)` computes `next` (supports functional updates) then calls your `set(n)` 
* It also sets `read.trigger = trigger` so `triggerRef(custom)` works. 

### Example: debounced ref

```js
import { customRef, watchEffect } from "./reactivity.js";

const search = customRef((_track, trigger) => {
  let value = "";
  let t = null;

  return {
    get() {
      return value;
    },
    set(v) {
      value = String(v ?? "");
      clearTimeout(t);
      t = setTimeout(() => trigger(), 250);
    }
  };
});

watchEffect(() => {
  console.log("search =", search.value);
});

search.value = "r";   // no immediate notify
search.value = "ra";  // still no immediate notify
search.value = "raw"; // after 250ms, triggers exactly once
```

## **15.5.4 `triggerRef(r)`**

### Signature

```js
triggerRef(r) => void
```

### Behavior (exact)

* If `r` is a function with `.trigger()` → calls it
* Else if `r` is an object with `.trigger()` → calls it
* Otherwise does nothing 

> Note
> This is designed to work with:
>
> * signals/refs (because `signal()` installs `.trigger()` for force-notify) 
> * `customRef` (explicitly sets `.trigger`) 

---

# **15.6 Object Property Refs (`toRef`, `toRefs`)**

## **15.6.1 `toRef(obj, key, defaultValue?)`**

### Signature

```js
toRef(obj, key, defaultValue?) => ComputedRefLike
```

### Behavior (exact)

Implemented as a writable `computed({ get, set }, null, { keepAlive: true })` :

* `get()` returns:

  * `obj[key]` when defined
  * else `defaultValue` (only when the property is `undefined`) 
* `set(v)` assigns `obj[key] = v` when `obj` exists 
* It forces `{ keepAlive: true }` 

> Tip
> `keepAlive: true` prevents a computed from auto-detaching when it temporarily has no subscribers (important for “property refs” that get passed around). The computed node only auto-detaches when `keepAlive !== true` and it has no subscribers.

### Example

```js
import { reactive, toRef, watchEffect } from "./reactivity.js";

const state = reactive({ name: "Ada" });
const name = toRef(state, "name", "Anonymous");

watchEffect(() => console.log("name:", name.value));

state.name = "Grace"; // updates name ref
name.value = "Linus"; // writes through to state.name
```

## **15.6.2 `toRefs(obj)`**

### Signature

```js
toRefs(obj) => object|array
```

### Behavior (exact)

* If `obj` is not an object, returns it unchanged. 
* Returns:

  * an array of refs if `obj` is an array
  * an object map otherwise
* Uses `Object.keys(obj)` and assigns `out[k] = toRef(obj, k)` for each key. 

### Example

```js
import { reactive, toRefs, watchEffect } from "./reactivity.js";

const state = reactive({ a: 1, b: 2 });
const { a, b } = toRefs(state);

watchEffect(() => console.log(a.value + b.value));

state.a = 10;  // triggers
b.value = 5;   // triggers (writes through)
```

---

# **15.7 Vue-Like Watchers (`watchEffect`, `watch`)**

## **15.7.1 `watchEffect(fn, opts?)`**

### Signature

```js
watchEffect((onCleanup) => void | (() => void), opts?) => stop()
```

### Behavior (exact)

* `flush` defaults to `"pre"`
* `priority` mapping:

  * `"pre"` → `"high"`
  * `"post"` → `"low"`
  * anything else → `"normal"` 
* `sync` is true when `flush === "sync"` or `opts.sync === true` 
* It calls your function as: `fn((cb) => onCleanup(cb))`

  * if your function returns another function, it’s also registered as cleanup. 

#### Options

| Option    | Type                                  |     Default | Meaning                                      | Notes                                                               |
| --------- | ------------------------------------- | ----------: | -------------------------------------------- | ------------------------------------------------------------------- |
| `flush`   | `"pre" \| "post" \| "sync" \| string` |     `"pre"` | Determines scheduling priority and sync mode | Only `"pre"`, `"post"`, `"sync"` get special handling in this code  |
| `sync`    | boolean                               |     `false` | Forces sync effect creation                  | Also implied by `flush:"sync"`                                      |
| `onError` | `(err) => void`                       | `undefined` | Error hook forwarded to `effect`             | Passed as `{ onError: opts.onError }`                               |

### Example: cleanup runs before rerun

```js
import { ref, watchEffect } from "./reactivity.js";

const n = ref(0);

const stop = watchEffect((onCleanup) => {
  console.log("run with", n.value);

  onCleanup(() => {
    console.log("cleanup for", n.value);
  });
});

n.value++;
n.value++;

stop(); // also triggers cleanup via effect disposal semantics
```

### Example: `flush: "post"` vs default

```js
import { ref, watchEffect } from "./reactivity.js";

const n = ref(0);

// high priority by default ("pre" -> "high") :contentReference[oaicite:70]{index=70}
watchEffect(() => console.log("pre/high:", n.value));

// low priority ("post" -> "low") :contentReference[oaicite:71]{index=71}
watchEffect(() => console.log("post/low:", n.value), { flush: "post" });

n.value++;
```

## **15.7.2 `watch(source, cb, opts?)`**

### Signature

```js
watch(source, (newVal, oldVal, onInvalidate) => void, opts?) => stop()
```

### `source` accepted shapes (as implemented)

* `Array` → watcher reads each element via `_readSource(...)` (functions are called; others are `unref(...)`). 
* `function` → called directly as the source getter
* `ref-like` → `unref(source)`
* anything else → treated as a value (often an object)

### Deep default (important)

`deepDefault` becomes `true` when `source` is:

* an object
* not an array
* not a ref
* not a function 

Then:

* `deep = opts.deep ?? deepDefault` 

> Warning
> Passing a plain object (including a reactive proxy) as `source` will default to `deep: true`. That means `_traverse(...)` can walk the entire structure. 

### Callback execution rules (exact)

* The callback runs in `untrack(...)`, meaning **reads inside `cb` do not become dependencies**. 
* `onInvalidate(fn)` stores `fn` and runs it before the next callback execution. 
* For `flush: "post"`, callback is deferred with `nextTick(job)`. 
* If `opts.once === true`, the watcher stops after the first callback. 

### Change detection (exact)

* For array values: compares length, then element-by-element using `equals` (defaults to `Object.is`). 
* Otherwise: `changed = deep || !equals(v, oldValue)` 

> Note
> When `deep === true`, `changed` is always true **whenever the watcher re-runs**, because it uses `deep || ...`. The deep traversal is what creates the dependencies; the deep flag then guarantees the callback runs on any invalidation. 

#### Options

| Option      | Type                                  |       Default | Meaning                                      | Notes                                                                                     |
| ----------- | ------------------------------------- | ------------: | -------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `flush`     | `"pre" \| "post" \| "sync" \| string` |       `"pre"` | Scheduling mode                              | Affects `priority`, `sync`, and whether callbacks defer via `nextTick` for `"post"`       |
| `sync`      | boolean                               |       `false` | Passed to underlying watcher effect creation | Also implied by `flush:"sync"`                                                            |
| `deep`      | boolean                               | `deepDefault` | Enables deep traversal                       | Defaults true for object sources (see above)                                              |
| `equals`    | `(a:any,b:any)=>boolean`              |   `Object.is` | Equality check                               | Used for comparisons (including array elements)                                           |
| `immediate` | boolean                               |       `false` | Call `cb` immediately after first value read | First `oldVal` passed to cb is `undefined` (implementation passes `undefined` when INIT)  |
| `once`      | boolean                               |       `false` | Auto-stop after first callback               | Stops inside job after first run                                                          |
| `onError`   | `(err)=>void`                         |   `undefined` | Error hook                                   | Forwarded into error handling                                                             |

### Example: watch multiple sources

```js
import { ref, watch } from "./reactivity.js";

const a = ref(1);
const b = ref(2);

const stop = watch(
  [a, b],
  (newVals, oldVals = [], onInvalidate) => {
    const [na, nb] = newVals;
    const [oa, ob] = oldVals;

    console.log("a:", oa, "->", na, "| b:", ob, "->", nb);

    onInvalidate(() => {
      console.log("invalidated");
    });
  },
  { immediate: true }
);

a.value++;
b.value++;

stop();
```

### Example: avoid deep traversal by using a getter source

```js
import { reactive, watch } from "./reactivity.js";

const state = reactive({ user: { name: "Ada", meta: { id: 1 } } });

// ✅ Only track exactly what you care about:
watch(
  () => state.user.name,
  (name) => console.log("name changed:", name)
);

// ⚠️ This defaults to deep watch (can traverse everything):
watch(state, () => console.log("something in state changed"));
```

---

# **15.8 React-Like Hooks (Not React)**

These are convenience APIs that return familiar tuples, but they run on RawNode Reactive’s scheduler and reactive graph — they’re not tied to a component render loop. 

## **15.8.1 `useState(initial, opts?)`**

### Signature

```js
useState(initial, opts?) => [stateSignal, setState]
```

### Behavior

* If `initial` is a function, it is called once to get initial value. 
* `setState(v)` delegates to `signal.set(v)` (supports functional updates). 

### Example

```js
import { useState, watchEffect } from "./reactivity.js";

const [count, setCount] = useState(0);

watchEffect(() => console.log("count:", count()));

setCount(1);
setCount((n) => n + 1);
```

## **15.8.2 `useReducer(reducer, initialArg, init?, opts?)`**

### Signature

```js
useReducer(reducer, initialArg, init?, opts?) => [stateSignal, dispatch]
```

### Behavior

* Initial state is `init(initialArg)` if `init` is provided; else `initialArg`. 
* `dispatch(action)` updates state via functional setter: `prev => reducer(prev, action)` 

### Example

```js
import { useReducer, watchEffect } from "./reactivity.js";

function reducer(state, action) {
  if (action.type === "inc") return state + 1;
  if (action.type === "add") return state + action.n;
  return state;
}

const [count, dispatch] = useReducer(reducer, 0);

watchEffect(() => console.log("count:", count()));

dispatch({ type: "inc" });
dispatch({ type: "add", n: 5 });
```

## **15.8.3 `useRef(initialValue)`**

### Signature

```js
useRef(initialValue) => { current: any }
```

### Behavior

Returns a stable box object. It is explicitly **not reactive**. 

### Example

```js
import { useRef } from "./reactivity.js";

const el = useRef(null);
el.current = document?.querySelector?.("#app") ?? null;
```

## **15.8.4 `useMemo(factory, deps?, opts?)` and `useCallback(fn, deps?, opts?)`**

### Signatures

```js
useMemo(factory, deps?, opts?) => computedRefLike
useCallback(fn, deps?, opts?) => computedRefLike
```

### Behavior

* `useMemo` is implemented via `computed(...)` and (if `deps` is an array) explicitly reads each dep via `_readSource(dep)` before running `factory()`. 
* `useCallback` is literally `useMemo(() => fn, deps, opts)`. 

### Example

```js
import { ref, useMemo, watchEffect } from "./reactivity.js";

const a = ref(2);
const b = ref(3);

const sum = useMemo(() => a.value + b.value, [a, b]);

watchEffect(() => console.log("sum:", sum.value));

a.value = 10;
```

## **15.8.5 `useEffect(fn, deps?, opts?)`**

### Signature

```js
useEffect(fn, deps?, opts?) => stop()
```

### Two modes (exact)

**A) deps-array mode**

* If `deps` is an array, `useEffect` uses `watch(...)` with:

  * source getter: `() => deps.map(d => _readSource(d))`
  * callback: calls `fn()` inside `untrack(...)` and registers cleanup via `onInvalidate` when `fn` returns a function
  * options default: `{ immediate: true, flush: "post" }` merged with your `opts` 

**B) fine-grained mode**

* If `deps` is not an array, it returns `effect(fn, null, { priority: "low", ...opts })` (low priority “post-ish”). 

> Tip
> If you want reads inside `fn()` to become dependencies, **do not pass a deps array**. In deps-array mode, the callback body is untracked by design. 

### Example: deps-array mode (explicit dependencies only)

```js
import { ref, useEffect } from "./reactivity.js";

const a = ref(1);
const b = ref(2);

const stop = useEffect(() => {
  console.log("runs when a/b change (only):", a.value, b.value);
  return () => console.log("cleanup");
}, [a, b]);

a.value++;
b.value++;

stop();
```

### Example: fine-grained mode (dependencies come from reads)

```js
import { ref, useEffect } from "./reactivity.js";

const a = ref(1);
const b = ref(2);

// No deps array: fine-grained tracking based on reads.
const stop = useEffect(() => {
  console.log("depends on what I read:", a.value);
});

// Changing a triggers; changing b does not (unless read).
a.value++;
b.value++;

stop();
```

## **15.8.6 `useLayoutEffect(fn, deps?, opts?)`**

### Signature

```js
useLayoutEffect(fn, deps?, opts?) => stop()
```

### Behavior (exact)

* deps-array mode uses `watch(..., { immediate: true, flush: "sync", ...opts })` 
* fine-grained mode uses `effect(fn, null, { sync: true, priority: "high", ...opts })` 

This makes the initial setup synchronous (`sync: true`) and schedules work at high priority. 

## **15.8.7 `useTransition()`**

### Signature

```js
useTransition() => [pendingSignal, start(fn)]
```

### Behavior (exact)

* `pending` is a boolean signal starting at `false` 
* `start(fn)`:

  1. sets `pending` to `true`
  2. runs `fn()` inside `startTransition(...)`
  3. in a `finally`, schedules `nextTick(() => pending.set(false))`, meaning it clears `pending` when the scheduler is idle 

### Example

```js
import { useTransition, watchEffect } from "./reactivity.js";

const [pending, start] = useTransition();

watchEffect(() => console.log("pending:", pending.value));

start(() => {
  // do some updates that may schedule low-priority work
});
```

## **15.8.8 `useTransitionState()`**

### Signature

```js
useTransitionState() => [stateSignal, start(fn)]
```

### Behavior (exact)

* `state` is a signal initialized to `"idle"` 
* `start(fn)` sets `"pending"`, calls `startTransition(() => { fn(); state.set("idle"); })` — note it returns to `"idle"` immediately after `fn()` completes (no `nextTick` here). 

> Note
> If you need “pending until scheduler idle”, use `useTransition()` (boolean pending + `nextTick`) rather than `useTransitionState()`. The difference is explicit in the implementations. 

---

# **15.9 Edge Cases & Gotchas**

### **15.9.1 `isRef` can be broad**

Because object refs are detected by “has own `value` property”, plain objects shaped like `{ value: ... }` will count as refs. 

### **15.9.2 Immediate watch old value**

When `immediate: true`, the watcher passes `undefined` as the previous value (the implementation converts the INIT symbol into `undefined`). 

### **15.9.3 Deep watch does traversal, not deep diff**

Deep mode depends on `_traverse(...)` to register dependencies. It does not do structural deep equality; it guarantees callback execution on any invalidation by using `deep || ...`. 

### **15.9.4 `flush: "post"` uses `nextTick`**

`watch(..., { flush: "post" })` defers the callback via `nextTick(job)`. 
And `nextTick` itself resolves:

* immediately on next microtask if there’s no work and not flushing
* otherwise after the scheduler reaches idle (it enqueues and drains `_nextTickQ`) 

---

# **15.10 Performance Notes**

* Prefer `watch(() => pick(state), cb)` over `watch(state, cb)` when the object is large, because object-source watchers default to `deep: true` and traverse. 
* `watch([a,b,c], ...)` allocates a new array snapshot each run (the code constructs a new array of values each time). This is usually fine, but can matter in very hot paths. 
* In deps-array `useEffect`, dependency computation is `deps.map(...)` inside a watch source getter; keep deps lists small and stable. 

---

# **15.11 Security & Safety Notes**

These APIs execute user-provided functions (`get`, `set`, watcher callbacks, effects). The runtime guards against crashes in some places via internal error handling, but you should still treat callbacks as privileged code.

From a security posture, the key thing is: **don’t pass untrusted code** into watchers/effects.

---

# **15.12 Summary**

In this chapter you learned:

* How the compatibility layer exposes aliases (`createSignal`, `createEffect`, `createMemo`) and guard helpers (`isSignal`, `isRef`). 
* How `ref` differs from `shallowRef` (object auto-reactivity vs shallow storage). 
* How `customRef` implements track/trigger and how `triggerRef` force-invalidates. 
* How `toRef`/`toRefs` wrap object properties with a keep-alive computed. 
* How watchers (`watchEffect`, `watch`) handle flush modes, deep traversal, invalidation cleanup, and post-flush deferral with `nextTick`. 
* How React-ish hooks map onto the underlying primitives, including transitions that settle on scheduler idle. 

---

Reply: “Begin Chapter 16” to continue.

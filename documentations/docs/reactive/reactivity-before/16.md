# **RawNode Reactive — `resources/assets/js/reactive/libs/reactivity.js` Documentation**

## **CHAPTER 16 — Compatibility Layer: Vue-Style Refs/Watchers + React-Style Hooks**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose / Why This Layer Exists**

RawNode Reactive’s core primitives (`signal`, `effect`, `computed`, `reactive`, etc.) are intentionally minimal and framework-agnostic. This chapter documents the **additive compatibility layer** that ships *inside the same module* and provides **Vue-like** and **React-like** API shapes to reduce onboarding friction—without changing the underlying reactive engine. ✅ Confirmed.

This layer is especially useful when:

* Your team already “thinks” in Vue refs + `watch()`/`watchEffect()`.
* You want React-flavored hooks (`useState`, `useEffect`, etc.) **without React**.
* You’re building adapters that need a familiar surface area while still using fine-grained reactivity.

> Note
> This compatibility layer is **additive**: it does not remove or replace the core APIs; it’s just a set of wrappers and aliases built on top of them. ✅ Confirmed.

---

# **2. What It Is vs What It Isn’t**

### **✅ It is**

* A **naming + ergonomics layer**: aliases and helper functions that wrap core primitives. ✅ Confirmed.
* A **hybrid** approach:

  * Vue-ish refs: `.value` support, `unref`, `toRefs`, `customRef`
  * Vue-ish watchers: `watchEffect`, `watch`, plus flush modes
  * React-ish hooks: `useState`, `useReducer`, `useEffect`, `useTransition`, etc. ✅ Confirmed.

### **❌ It isn’t**

* React or Vue runtime semantics (no component renderer implied).
* A “strictly React-like” dependency model everywhere (some functions still participate in fine-grained dependency tracking because they’re built on `computed` / `effect`).

> Tip
> Use this compatibility layer when you want **familiar shapes**, but keep your mental model grounded in RawNode’s fine-grained graph (signals → effects/computeds). That’s what actually drives updates.

---

# **3. Mental Model (How It Works Internally)**

All compatibility helpers are **thin wrappers** around the same engine:

* **`ref()`** is effectively: `signal(value)` + `.value` sugar + object auto-`reactive()` wrapping. ✅ Confirmed.
* **`watchEffect()`** is effectively: `effect(() => fn(onCleanup))` + scheduler priority derived from `flush`. ✅ Confirmed.
* **`watch()`** is effectively: `effect(() => read source; compare; run cb)` + optional deep traversal + optional `nextTick()` for “post” flushing + cancellation token. ✅ Confirmed.
* **React-like hooks** are wrappers around `signal`, `computed`, `watch`, `effect`, and `startTransition`. ✅ Confirmed.

### **Flow diagram**

```text
Core primitives (signal/effect/computed/reactive)
        ^
        |  (thin wrappers)
        |
Compatibility layer
  - Vue-ish: ref/shallowRef/customRef/toRefs
  - Vue-ish: watchEffect/watch (+ flush scheduling)
  - React-ish: useState/useEffect/useTransition
```

---

# **4. Compatibility API Surface (Overview Table)**

| Export               | Type     | Purpose                                                          | Stable?              |                      |
| -------------------- | -------- | ---------------------------------------------------------------- | -------------------- | -------------------- |
| `createSignal`       | alias    | Alias of `signal`                                                | ✅ Confirmed (exists) |                      |
| `createEffect`       | alias    | Alias of `effect`                                                | ✅ Confirmed (exists) |                      |
| `createMemo`         | alias    | Alias of `memo`                                                  | ✅ Confirmed (exists) |                      |
| `isSignal`           | function | Type guard for callable signals                                  | ✅ Confirmed (exists) |                      |
| `isRef`              | function | “Ref-like” type guard (broad)                                    | ✅ Confirmed (exists) |                      |
| `unref`              | function | Read a ref/signal/computed or return input                       | ✅ Confirmed (exists) |                      |
| `toValue`            | alias    | Alias of `unref`                                                 | ✅ Confirmed (exists) |                      |
| `ref`                | function | Vue-like ref (callable + `.value`) with object auto-`reactive()` | ✅ Confirmed (exists) |                      |
| `shallowRef`         | function | Vue-like shallow ref                                             | ✅ Confirmed (exists) |                      |
| `customRef`          | function | Vue-like `customRef(track, trigger)`                             | ✅ Confirmed (exists) |                      |
| `triggerRef`         | function | Force-trigger a ref if it exposes `.trigger()`                   | ✅ Confirmed (exists) |                      |
| `toRef`              | function | Ref view of `obj[key]` via writable computed                     | ✅ Confirmed (exists) |                      |
| `toRefs`             | function | Map object keys → `toRef()`                                      | ✅ Confirmed (exists) |                      |
| `watchEffect`        | function | Vue-like watchEffect with flush modes                            | ✅ Confirmed (exists) |                      |
| `watch`              | function | Vue-like watch with deep + flush + invalidate                    | ✅ Confirmed (exists) |                      |
| `watchPostEffect`    | function | Convenience: `watchEffect(..., { flush: "post" })`               | ✅ Confirmed (exists) |                      |
| `watchSyncEffect`    | function | Convenience: `watchEffect(..., { flush: "sync" })`               | ✅ Confirmed (exists) |                      |
| `useState`           | function | React-like `useState` built on signals                           | ✅ Confirmed (exists) |                      |
| `useReducer`         | function | React-like `useReducer` built on signals                         | ✅ Confirmed (exists) |                      |
| `useRef`             | function | React-like non-reactive stable box                               | ✅ Confirmed (exists) |                      |
| `useMemo`            | function | React-like memo built on `computed`                              | ✅ Confirmed (exists) |                      |
| `useCallback`        | function | React-like callback memo via `useMemo`                           | ✅ Confirmed (exists) |                      |
| `useEffect`          | function | React-like effect wrapper (deps-array supported)                 | ✅ Confirmed (exists) |                      |
| `useLayoutEffect`    | function | React-like “layout” effect wrapper                               | ✅ Confirmed (exists) |                      |
| `useTransition`      | function | React-ish transition with `pending` signal                       | ✅ Confirmed (exists) |                      |
| `useTransitionState` | function | Transition with `"idle"                                          | "pending"` signal    | ✅ Confirmed (exists) |

> Note
> “Stable?” here means “confirmed present in the module source.” Long-term API stability policy is not stated in code, so treat these as **supported, but versioned by your project**.

---

# **5. Aliases & Type Utilities**

## **5.1 `createSignal`, `createEffect`, `createMemo`**

### **Signatures**

```js
export const createSignal = signal;
export const createEffect = effect;
export const createMemo = memo;
```

### **Behavior**

* Pure aliases for familiarity (Solid-ish naming). ✅ Confirmed.

### **Example**

```js
import { createSignal, createEffect } from "./reactivity.js";

const count = createSignal(0);

createEffect(() => {
  console.log("count =", count());
});

count.set(1);
```

---

## **5.2 `isSignal(v)`**

### **Signature**

```js
isSignal(v): boolean
```

### **Rule**

Returns true when `v` is a **callable function** with a `.set()` function (the signal shape in this engine). ✅ Confirmed.

### **Example**

```js
import { signal, isSignal } from "./reactivity.js";

const s = signal(123);
console.log(isSignal(s)); // true
console.log(isSignal(() => 1)); // false
```

---

## **5.3 `isRef(v)`, `unref(v)`, `toValue(v)`**

### **Signatures**

```js
isRef(v): boolean
unref(v): any
toValue(v): any // alias of unref
```

### **Confirmed behavior**

* For **functions**, `isRef()` returns true if the function:

  * is decorated as a ref (`__v_isRef` or `__rn_isRef`), or
  * is a computed (`_isComputed === true`), or
  * matches the signal shape (`isSignal(v)`). ✅ Confirmed.
* For **objects**, `isRef()` returns true if:

  * decorated flags exist, **or**
  * the object has an *own* `"value"` property. ✅ Confirmed.
* `unref(v)`:

  * If `v` is a function and `isRef(v)`, returns `v()`
  * If `v` is a ref-like object, returns `v.value`
  * Otherwise returns `v` unchanged. ✅ Confirmed.

> Warning
> `isRef()` is intentionally **broad for objects**: *any object with an own `value` property* is treated as a ref. That means `unref({ value: 123 })` will return `123` even if you didn’t intend “ref semantics.” ✅ Confirmed.

### **Example: safe usage**

```js
import { unref, isRef } from "./reactivity.js";

function readMaybeRef(x) {
  return isRef(x) ? unref(x) : x;
}
```

### **Example: avoid false positives**

```js
import { unref } from "./reactivity.js";

const config = { value: "high" };
console.log(unref(config)); // "high" (might be surprising)
```

---

# **6. Vue-Style Refs**

## **6.1 `ref(value, opts?)`**

### **Signature**

```js
ref(value, opts?): Ref<T>
```

A “ref” in this engine is still a **callable function** (to preserve existing ergonomics), but it also exposes a Vue-like `.value` getter/setter. ✅ Confirmed.

### **Key behaviors**

* If `value` is an object at creation time, it is wrapped with `reactive(value)` immediately. ✅ Confirmed.
* Assigning an object later (via `.set()` / `.value =`) also wraps with `reactive()` (deep). ✅ Confirmed.
* Default equality semantics are **identity-based** (`Object.is`) unless you pass `opts.equals`. ✅ Confirmed.

### **`opts`**

`ref()` forwards options to the underlying `signal()` after applying a default `equals`.

| Option   | Type                |     Default | Meaning                            | Notes                                                         |
| -------- | ------------------- | ----------: | ---------------------------------- | ------------------------------------------------------------- |
| `equals` | `(a, b) => boolean` | `Object.is` | Equality check to suppress updates | Applied automatically if not provided.                        |
| `name`   | `string`            | `undefined` | Optional debug name                | Passed through to underlying signal (signal supports `name`). |

### **Example: `.value` + callable reads**

```js
import { ref, effect } from "./reactivity.js";

const count = ref(0);

effect(() => {
  console.log("count =", count.value); // or count()
});

count.value++;
```

### **Example: object auto-reactivity**

```js
import { ref, effect } from "./reactivity.js";

const user = ref({ name: "Ada", age: 20 });

effect(() => {
  console.log("age =", user.value.age);
});

user.value.age++; // triggers because inner object is reactive()
```

---

## **6.2 `shallowRef(value, opts?)`**

### **Signature**

```js
shallowRef(value, opts?): Ref<T>
```

`shallowRef` is a ref that does **not** deep-wrap objects; it still uses ref identity semantics and exposes `.value`. ✅ Confirmed.

### **When to use**

* You want to store a large object, class instance, DOM node, etc.
* You only want updates when replacing the whole `.value`.

### **Example**

```js
import { shallowRef, effect } from "./reactivity.js";

const box = shallowRef({ nested: { n: 1 } });

effect(() => {
  console.log("box changed:", box.value);
});

// This will NOT necessarily trigger deep changes (it’s shallow).
box.value.nested.n++;

// This WILL trigger (replacing the root value).
box.value = { nested: { n: 2 } };
```

---

## **6.3 `customRef(factory)`**

### **Signature**

```js
customRef((track, trigger) => ({ get, set })): Ref<T>
```

* Internally, `customRef` uses a private dependency signal (`dep = signal(0)`), and:

  * `track()` reads that signal,
  * `trigger()` increments it,
  * reads always call `track()` before `get()`. ✅ Confirmed.

### **Why it’s useful**

* Debounced refs
* Throttled refs
* Proxied refs (e.g., sync to localStorage)
* Validation or normalization on set

### **Example: debounced ref**

```js
import { customRef, watchEffect } from "./reactivity.js";

function debouncedRef(initial, ms = 200) {
  let t = 0;
  let value = initial;

  return customRef((track, trigger) => ({
    get() {
      track();
      return value;
    },
    set(v) {
      clearTimeout(t);
      t = setTimeout(() => {
        value = v;
        trigger();
      }, ms);
    },
  }));
}

const query = debouncedRef("");

watchEffect(() => {
  console.log("query =", query.value);
});

query.value = "h";
query.value = "he";
query.value = "hel"; // only the debounced final value triggers
```

### **Example: manual “poke” compatibility**

`customRef` exposes a `read.trigger = trigger` specifically so `triggerRef()` can force notification. ✅ Confirmed.

---

## **6.4 `triggerRef(r)`**

### **Signature**

```js
triggerRef(r): void
```

* If `r` is a callable ref/signal with `.trigger()`, it calls it.
* If `r` is an object with `.trigger()`, it calls it. ✅ Confirmed.

### **Use case**

You mutated a non-reactive internal field and want to force an update (common with shallow refs or custom refs).

---

## **6.5 `toRef(obj, key, defaultValue?)` and `toRefs(obj)`**

### **`toRef` signature**

```js
toRef(obj, key, defaultValue?): RefLike<T>
```

`toRef` returns a **writable computed** that:

* reads `obj[key]` (or `defaultValue` if undefined),
* writes back to `obj[key]`,
* and is created with `{ keepAlive: true }`. ✅ Confirmed.

> Note
> `keepAlive: true` matters because computeds in this engine can detach from sources when unused unless kept alive. `toRef` opts into staying subscribed. ✅ Confirmed.

### **`toRefs` signature**

```js
toRefs(obj): Record<string, RefLike<any>> | Array<RefLike<any>>
```

* Creates a new object (or array) and maps each `Object.keys(obj)` key to `toRef(obj, key)`. ✅ Confirmed.

> Warning
> `toRefs()` uses `Object.keys()`, so it ignores:
>
> * symbol keys
> * non-enumerable keys
>   ✅ Confirmed.

### **Example**

```js
import { reactive, toRefs, effect } from "./reactivity.js";

const state = reactive({ a: 1, b: 2 });
const { a, b } = toRefs(state);

effect(() => console.log("a =", a.value, "b =", b.value));

state.a++;
b.value = 99;
```

---

# **7. Vue-Style Watchers**

## **7.1 `watchEffect(fn, opts?)`**

### **Signature**

```js
watchEffect((onCleanup) => void | (() => void), opts?): () => void
```

### **Behavior**

* Uses `effect()` internally. ✅ Confirmed.
* Your callback receives `onCleanup(cb)` which registers cleanup via the module’s `onCleanup()` mechanism. ✅ Confirmed.
* If your callback returns a function, that function is also registered as cleanup. ✅ Confirmed.
* Scheduling is controlled by `opts.flush`:

  * `"pre"` → priority `"high"`
  * `"post"` → priority `"low"`
  * otherwise → priority `"normal"`
  * `"sync"` (flush) or `opts.sync === true` forces synchronous execution. ✅ Confirmed.

### **Options**

| Option    | Type                                  |     Default | Meaning                             | Notes                                                                |
| --------- | ------------------------------------- | ----------: | ----------------------------------- | -------------------------------------------------------------------- |
| `flush`   | `"pre" \| "post" \| "sync" \| string` |     `"pre"` | Sets scheduler priority and/or sync | `"sync"` implies sync run; priority becomes `"normal"` in code path. |
| `sync`    | `boolean`                             |     `false` | Forces sync run                     | Also set when `flush === "sync"`.                                    |
| `onError` | `(err) => void`                       | `undefined` | Error handler                       | Passed through to internal `effect` error funnel.                    |

### **Example: cleanup**

```js
import { signal, watchEffect } from "./reactivity.js";

const id = signal(1);

const stop = watchEffect((onCleanup) => {
  const current = id();
  const t = setInterval(() => console.log("tick for id", current), 100);

  onCleanup(() => clearInterval(t));
});

// later
id.set(2);   // cleanup runs before the effect re-runs
// stop();   // stops permanently (disposes the underlying effect)
```

---

## **7.2 `watch(source, cb, opts?)`**

### **Signature**

```js
watch(source, (newVal, oldVal, onInvalidate) => void, opts?): () => void
```

### **Supported `source` forms**

* `Array` of sources → returns an array of values (read via `_readSource`) ✅ Confirmed.
* `function` → called as `source()` ✅ Confirmed.
* `ref-like object` → read via `unref(source)` ✅ Confirmed.
* Any other value → treated as constant ✅ Confirmed.

### **Deep behavior (default is not always false)**

If `source` is a **plain object** (not array, not ref, not function), `deep` defaults to `true`. ✅ Confirmed.

### **Invalidate / cleanup behavior**

* Your callback receives `onInvalidate(fn)`. The last invalidation function (if any) runs **before** the next callback run. ✅ Confirmed.

### **Flush + cancellation semantics**

* If `flush === "post"`, the callback is deferred via `nextTick(job)`. ✅ Confirmed.
* A `jobToken` is used so only the latest scheduled callback runs (older scheduled jobs cancel themselves). ✅ Confirmed.

### **Options**

| Option      | Type                                  |     Default | Meaning                            | Notes                                                                      |
| ----------- | ------------------------------------- | ----------: | ---------------------------------- | -------------------------------------------------------------------------- |
| `flush`     | `"pre" \| "post" \| "sync" \| string` |     `"pre"` | Controls scheduling                | `"post"` defers with `nextTick`. `"sync"` forces sync effect. ✅ Confirmed. |
| `sync`      | `boolean`                             |     `false` | Forces sync                        | Also enabled by `flush === "sync"`. ✅ Confirmed.                           |
| `deep`      | `boolean`                             |  *computed* | Deep traversal                     | Defaults true for plain object sources. ✅ Confirmed.                       |
| `equals`    | `(a,b)=>boolean`                      | `Object.is` | Change detection                   | For arrays: element-level compare. ✅ Confirmed.                            |
| `immediate` | `boolean`                             |     `false` | Run callback on first evaluation   | ✅ Confirmed.                                                               |
| `once`      | `boolean`                             |     `false` | Auto-stop after first callback run | ✅ Confirmed.                                                               |
| `onError`   | `(err)=>void`                         | `undefined` | Error handler                      | Routed through the module error funnel. ✅ Confirmed.                       |

### **Example: classic signal watch**

```js
import { signal, watch } from "./reactivity.js";

const count = signal(0);

const stop = watch(
  () => count(), // function source
  (nv, ov) => {
    console.log("count changed:", ov, "→", nv);
  },
  { immediate: true }
);

count.set(1);
stop();
```

### **Example: `flush: "post"` + invalidation**

```js
import { signal, watch, nextTick } from "./reactivity.js";

const q = signal("a");

watch(
  () => q(),
  (nv, ov, onInvalidate) => {
    let cancelled = false;
    onInvalidate(() => (cancelled = true));

    // Simulate async work started by this run:
    setTimeout(() => {
      if (!cancelled) console.log("async finished for", nv);
    }, 50);
  },
  { flush: "post", immediate: true }
);

// multiple quick changes: only the latest scheduled callback should win
q.set("ab");
q.set("abc");

await nextTick(); // callback is scheduled via nextTick when flush="post"
```

---

## **7.3 `watchPostEffect` and `watchSyncEffect`**

### **Signatures**

```js
watchPostEffect(fn, opts?)
watchSyncEffect(fn, opts?)
```

These are convenience wrappers:

* `watchPostEffect` forces `{ flush: "post" }`
* `watchSyncEffect` forces `{ flush: "sync" }` ✅ Confirmed.

---

# **8. React-Style Hooks (Not React, Just Familiar Shapes)**

The module explicitly labels these as **React-like hooks** (not React). ✅ Confirmed.

## **8.1 `useState(initial, opts?)`**

### **Signature**

```js
useState(initial, opts?): [Signal<T>, (next) => void]
```

### **Behavior**

* If `initial` is a function, it’s called once to produce the initial value. ✅ Confirmed.
* Returns `[signal, setState]` where `setState(v)` calls `signal.set(v)`. ✅ Confirmed.

### **Example**

```js
import { useState, effect } from "./reactivity.js";

const [count, setCount] = useState(0);

effect(() => console.log("count =", count()));

setCount(1);
setCount((x) => x + 1);
```

---

## **8.2 `useReducer(reducer, initialArg, init?, opts?)`**

### **Signature**

```js
useReducer(reducer, initialArg, init?, opts?): [Signal<S>, (action) => void]
```

### **Behavior**

* Computes initial state as `init(initialArg)` if `init` is a function, else `initialArg`. ✅ Confirmed.
* `dispatch(action)` updates state by `signal.set(prev => reducer(prev, action))`. ✅ Confirmed.

### **Example**

```js
import { useReducer, effect } from "./reactivity.js";

function reducer(state, action) {
  if (action.type === "inc") return state + 1;
  if (action.type === "add") return state + action.n;
  return state;
}

const [count, dispatch] = useReducer(reducer, 0);

effect(() => console.log("count =", count()));

dispatch({ type: "inc" });
dispatch({ type: "add", n: 10 });
```

---

## **8.3 `useRef(initialValue)`**

### **Signature**

```js
useRef(initialValue): { current: any }
```

### **Behavior**

* Returns a stable box; it is **not reactive**. ✅ Confirmed.

### **Example**

```js
import { useRef } from "./reactivity.js";

const elRef = useRef(null);
elRef.current = document.querySelector("#app");
```

---

## **8.4 `useMemo(factory, deps?, opts?)` and `useCallback(fn, deps?, opts?)`**

### **Signatures**

```js
useMemo(factory, deps?, opts?): Computed<T>
useCallback(fn, deps?, opts?): Computed<Function>
```

### **Behavior**

* Implemented on top of `computed()`. ✅ Confirmed.
* If `deps` is an array, each dep is read using `_readSource(dep)` before running `factory()`. ✅ Confirmed.

> Warning
> Because `useMemo` uses `computed(() => factory())`, any reactive reads *inside* `factory()` can still become dependencies (fine-grained model). This is not guaranteed to be “deps-only” like React.

### **Example**

```js
import { useMemo, signal, effect } from "./reactivity.js";

const a = signal(2);
const b = signal(3);

const sum = useMemo(() => a() + b(), [a, b]);

effect(() => console.log("sum =", sum()));
b.set(10);
```

---

## **8.5 `useEffect(fn, deps?, opts?)`**

### **Signature**

```js
useEffect(fn, deps?, opts?): () => void
```

Two modes:

1. **Deps array provided** → uses `watch()`:

* Watches `deps.map(_readSource)` ✅ Confirmed.
* Calls `fn()` untracked (`untrack(() => fn())`) so the callback body does **not** create dependencies. ✅ Confirmed.
* Defaults: `{ immediate: true, flush: "post" }`, then merges `opts` (your `opts` can override). ✅ Confirmed.

2. **No deps array** → uses `effect()`:

* Defaults to low priority: `{ priority: "low" }`, merged with `opts`. ✅ Confirmed.

### **Example: deps-array mode**

```js
import { useState, useEffect, nextTick } from "./reactivity.js";

const [count, setCount] = useState(0);

const stop = useEffect(() => {
  console.log("effect ran for count =", count());
}, [count]); // deps array

setCount(1);

// With default flush:"post", it runs via nextTick scheduling.
await nextTick();

stop();
```

### **Example: fine-grained mode**

```js
import { useState, useEffect } from "./reactivity.js";

const [count, setCount] = useState(0);

// No deps array: behaves like a normal fine-grained effect (low priority).
const stop = useEffect(() => {
  console.log("count =", count());
});

setCount(1);
stop();
```

---

## **8.6 `useLayoutEffect(fn, deps?, opts?)`**

### **Signature**

```js
useLayoutEffect(fn, deps?, opts?): () => void
```

Two modes:

1. **Deps array provided** → `watch()` with defaults `{ immediate: true, flush: "sync" }` (then merges `opts`). ✅ Confirmed.

2. **No deps array** → `effect()` with defaults `{ sync: true, priority: "high" }` (then merges `opts`). ✅ Confirmed.

### **Example**

```js
import { useLayoutEffect, useState } from "./reactivity.js";

const [w, setW] = useState(100);

useLayoutEffect(() => {
  // runs synchronously when w changes (deps-array mode uses flush:"sync")
  console.log("layout-sensitive width =", w());
}, [w]);

setW(200);
```

---

## **8.7 `useTransition()`**

### **Signature**

```js
useTransition(): [Signal<boolean>, (fn) => void]
```

### **Behavior**

* Returns:

  * `pending` signal (boolean)
  * `start(fn)` which:

    * sets `pending = true`
    * runs your `fn` inside `startTransition(...)`
    * then sets `pending = false` **after the scheduler becomes idle**, using `nextTick(() => pending.set(false))`. ✅ Confirmed.

### **Example**

```js
import { useTransition, signal, effect } from "./reactivity.js";

const items = signal([]);
const [pending, start] = useTransition();

effect(() => {
  console.log("pending =", pending());
});

start(() => {
  // simulate a burst of reactive writes
  items.set(Array.from({ length: 1000 }, (_, i) => i));
});
```

---

## **8.8 `useTransitionState()`**

### **Signature**

```js
useTransitionState(): [Signal<"idle"|"pending">, (fn) => void]
```

### **Behavior**

* Similar to `useTransition`, but:

  * state becomes `"idle"` immediately after `fn()` returns (still inside `startTransition`), **not** after scheduler idle. ✅ Confirmed.

> Tip
> Prefer `useTransition()` if you want a “pending” signal that tracks *scheduler idleness*. Use `useTransitionState()` if you just want a cheap `"pending" → "idle"` toggle around your transition callback.

---

# **9. Edge Cases & Gotchas (Read This Once)**

1. **`isRef()` for objects is broad**
   Any object with an own `value` prop counts as a ref. This can cause accidental unwrapping via `unref()` / `toValue()`. ✅ Confirmed.

2. **`watch()` deep defaults to true for plain-object sources**
   This is convenient, but can surprise you if you expected shallow watching. ✅ Confirmed.

3. **`watch(..., { flush: "post" })` cancels intermediate jobs**
   The `jobToken` ensures only the latest scheduled callback runs. Great for performance; surprising if you expected “every change triggers a callback later.” ✅ Confirmed.

4. **`useMemo` is built on `computed()`**
   It reads deps, but it’s still a fine-grained computed. If your `factory()` reads other reactive sources, those can also become dependencies.

5. **`useRef()` is not reactive**
   It’s just `{ current }`. Don’t expect effects to rerun when `current` changes. ✅ Confirmed.

---

# **10. Performance Notes**

* **Deep watch** uses a traversal over arrays/objects/collections and keeps a `seen` set to avoid cycles. This can be expensive for large graphs; prefer:

  * explicit sources (`watch(() => state.a, ...)`)
  * `deep: false`
  * targeted refs/computeds ✅ Confirmed.

* **`flush: "post"`** watchers and `useEffect(deps)` defer work using `nextTick()`. This usually helps responsiveness by moving callback work off the immediate reactive evaluation. ✅ Confirmed.

---

# **11. Summary**

This module’s compatibility layer gives you:

* Vue-ish ergonomics: `ref`, `shallowRef`, `customRef`, `toRefs`, `watchEffect`, `watch`
* React-ish ergonomics: `useState`, `useReducer`, `useEffect`, `useLayoutEffect`, `useTransition`
* All backed by the same fine-grained engine and scheduler—no framework swap required. ✅ Confirmed.

---

Reply: “Begin Chapter 17” to continue.

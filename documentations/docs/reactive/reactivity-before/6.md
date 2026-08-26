# **RawNode Reactive — `resources/assets/js/reactive/libs/reactivity.js` Documentation**

## **CHAPTER 6 — Compatibility Layer: Refs, Watchers, and React‑Like Hooks**

*(Production-Grade, Enterprise-Level Documentation)*

---



# **6.1 Purpose of This Chapter**

This chapter documents the **compatibility layer** and higher-level observation utilities shipped **inside** `reactivity.js`:

* **Vue-like “ref” ergonomics** (`ref`, `shallowRef`, `customRef`, `toRef`, `toRefs`, `unref`, …)
* **Watch APIs** (`watchEffect`, `watch`, `watchPostEffect`, `watchSyncEffect`)
* **React-like hooks** (not React, but familiar shapes): `useState`, `useReducer`, `useEffect`, `useLayoutEffect`, `useMemo`, `useCallback`, `useTransition`, `useTransitionState`

> Note
> Everything here is **additive**—it doesn’t replace the core “fine-grained” primitives. The file itself labels this section as a **“NEW: Vue-like + React-like Compatibility Layer (additive; does not remove anything)”**.

---

# **6.2 Mental Model**

## **6.2.1 “Refs” in this engine are callable**

Unlike Vue (where refs are objects), **refs here remain callable functions** for continuity with signals. The compatibility layer then **decorates** these functions to behave like Vue refs by adding:

* `__v_isRef === true`
* `__rn_isRef === true`
* a `.value` getter/setter that forwards to calling the function / calling `.set()`

So you can write either:

```js
count();        // callable
count.value;    // Vue-ish
count.set(123); // signal-style (when available)
```

✅ Confirmed by `_decorateCallableRef()` which defines those flags + the `.value` accessor.

---

## **6.2.2 Watchers are built on effects (and run through the scheduler)**

* `watchEffect()` is essentially an `effect()` that passes an `onCleanup()` registrar into your callback.
* `watch()` is implemented as an `effect()` that:

  * computes a “source value”
  * optionally deep-traverses it
  * compares it to the previous value
  * calls your callback via `untrack()` so callback reads **don’t** create dependencies

**Flush timing** maps to the scheduler via priority + sync mode:

* `flush: "pre"` ⇒ `priority: "high"`
* `flush: "post"` ⇒ `priority: "low"`
* otherwise ⇒ `priority: "normal"`
* `flush: "sync"` or `opts.sync === true` ⇒ run synchronously

---

## **6.2.3 React-like hooks are just thin wrappers**

These are **not React**, but familiar APIs that map directly onto:

* `signal()`
* `computed()`
* `watch()` / `watchEffect()`
* `startTransition()` / `nextTick()`

---

## **6.2.4 Flow diagram**

```txt
signal()/ref() reads
      │  (tracked)
      ▼
watchEffect(fn) ──────▶ effect() ──────▶ scheduler (lanes + priority)
      │                                 │
      │ onCleanup(cb)                   │ idle
      ▼                                 ▼
cleanup callbacks                 nextTick() resolves

watch(source, cb)
      │
      ├─ compute value (function/ref/object/array)
      ├─ optional deep traversal
      ├─ compare to previous
      └─ cb(new, old, onInvalidate) (untracked)
```

---

# **6.3 Export Surface Index (This Chapter)**

> Note
> This table lists only the APIs covered in **Chapter 6** (compat/ref/watch/hooks). Other exports in `reactivity.js` are covered in earlier/later chapters.

| Export                                          | Type             | Purpose                                                         | Stability   |
| ----------------------------------------------- | ---------------- | --------------------------------------------------------------- | ----------- |
| `createSignal`                                  | alias            | Alias of `signal`                                               | ✅ Confirmed |
| `createEffect`                                  | alias            | Alias of `effect`                                               | ✅ Confirmed |
| `createMemo`                                    | alias            | Alias of `memo`                                                 | ✅ Confirmed |
| `isSignal(v)`                                   | function         | Detect callable signal shape                                    | ✅ Confirmed |
| `isRef(v)`                                      | function         | Detect “ref-like” values (broad for objects)                    | ✅ Confirmed |
| `unref(v)` / `toValue(v)`                       | function / alias | Unwrap refs; passthrough otherwise                              | ✅ Confirmed |
| `ref(value, opts?)`                             | function         | Vue-like deep ref (objects become `reactive`)                   | ✅ Confirmed |
| `shallowRef(value, opts?)`                      | function         | Vue-like shallow ref                                            | ✅ Confirmed |
| `customRef(factory)`                            | function         | Vue-compatible custom ref via `track/trigger`                   | ✅ Confirmed |
| `triggerRef(r)`                                 | function         | Force-notify ref-like values that support `.trigger()`          | ✅ Confirmed |
| `toRef(obj, key, defaultValue?)`                | function         | Create a property-ref (writable computed)                       | ✅ Confirmed |
| `toRefs(obj)`                                   | function         | Convert all keys into `toRef()` refs                            | ✅ Confirmed |
| `watchEffect(fn, opts?)`                        | function         | Effect-like watcher with cleanup                                | ✅ Confirmed |
| `watch(source, cb, opts?)`                      | function         | Value watcher (deep + compare + invalidate)                     | ✅ Confirmed |
| `watchPostEffect(fn, opts?)`                    | function         | `watchEffect` with `flush:"post"`                               | ✅ Confirmed |
| `watchSyncEffect(fn, opts?)`                    | function         | `watchEffect` with `flush:"sync"`                               | ✅ Confirmed |
| `useState(initial, opts?)`                      | function         | Signal-based state tuple                                        | ✅ Confirmed |
| `useReducer(reducer, initialArg, init?, opts?)` | function         | Signal + reducer dispatch                                       | ✅ Confirmed |
| `useRef(initialValue)`                          | function         | Stable `{ current }` box (not reactive)                         | ✅ Confirmed |
| `useMemo(factory, deps?, opts?)`                | function         | `computed()` wrapper with dependency reads                      | ✅ Confirmed |
| `useCallback(fn, deps?, opts?)`                 | function         | `useMemo(() => fn)` wrapper                                     | ✅ Confirmed |
| `useEffect(fn, deps?, opts?)`                   | function         | React-ish effect: deps array => watch; else fine-grained effect | ✅ Confirmed |
| `useLayoutEffect(fn, deps?, opts?)`             | function         | Like `useEffect` but sync/high priority                         | ✅ Confirmed |
| `useTransition()`                               | function         | Returns `[pendingSignal, startTransitionFn]`                    | ✅ Confirmed |
| `useTransitionState()`                          | function         | Returns `[stateSignal, startTransitionFn]`                      | ✅ Confirmed |

---

# **6.4 Refs & Unwrapping**

## **6.4.1 `isSignal(v)`**

### **Signature**

```js
isSignal(v) => boolean
```

### **Behavior**

Returns `true` when `v` is a function with a `.set` function.

### **Example**

```js
import { signal, isSignal } from "./reactivity.js";

const count = signal(0);
console.log(isSignal(count)); // true
console.log(isSignal(() => 123)); // false
```

---

## **6.4.2 `isRef(v)` (Important: object detection is broad)**

### **Signature**

```js
isRef(v) => boolean
```

### **Behavior**

* For functions: true if flagged as ref, is a computed (`_isComputed`), or is a signal.
* For objects: true if it has ref flags **or** it simply has an own `value` property.

> Warning
> Any plain object like `{ value: 123 }` will satisfy `isRef()` because of `hasOwnProperty("value")`.
> This is intentional in code, but it can surprise you when using helpers like `proxyRefs()` (documented elsewhere in the same module).

### **Example**

```js
import { isRef, ref } from "./reactivity.js";

console.log(isRef(ref(1)));          // true
console.log(isRef({ value: 123 }));  // true  (broad object rule)
console.log(isRef({ val: 123 }));    // false
```

---

## **6.4.3 `unref(v)` and `toValue(v)`**

### **Signature**

```js
unref(v) => any
toValue(v) => any  // alias
```

### **Behavior**

* If `v` is a function and is a ref ⇒ returns `v()`; otherwise returns the function unchanged.
* If `v` is an object and is a ref ⇒ returns `v.value`.
* Else passthrough.

### **Example**

```js
import { unref, ref, toValue } from "./reactivity.js";

const n = ref(10);

console.log(unref(n));      // 10
console.log(toValue(n));    // 10

const fn = () => 99;
console.log(unref(fn));     // returns the function itself (not 99)
```

---

## **6.4.4 `ref(value, opts?)`**

### **Signature**

```js
ref(value, opts?) => CallableRef
```

### **What you get**

A **callable** ref function decorated with:

* `.value` getter/setter
* ref flags (`__v_isRef`, `__rn_isRef`)

### **Deep-reactive behavior**

If the initial value is an object, `ref()` wraps it in `reactive()` immediately.

Additionally, **setting** `.value` (or `.set()`) to an object will also wrap it in `reactive()` before storing.

### **Options**

`ref()` forwards options to the underlying `signal()`, but with Vue-ish default equality:

* if you did not provide `opts.equals`, it defaults to `Object.is` (not `===`)

| Option   | Type             |     Default | Meaning                      | Notes                                                 |
| -------- | ---------------- | ----------: | ---------------------------- | ----------------------------------------------------- |
| `equals` | `(a,b)=>boolean` | `Object.is` | Value equality check         | Different from `signal()` default `===`               |
| `name`   | `string`         | `undefined` | Passed through to `signal()` | Useful for dev snapshots/registry elsewhere in module |

### **Example: deep ref**

```js
import { ref, watchEffect, nextTick } from "./reactivity.js";

const user = ref({ name: "Ada", tags: ["math"] });

watchEffect(() => {
  console.log("name:", user.value.name);
});

user.value.name = "Grace";

// allow scheduler to flush
await nextTick();
```

### **Example: functional set**

```js
import { ref } from "./reactivity.js";

const n = ref(1);
n.set(v => v + 1);
console.log(n.value); // 2
```

---

## **6.4.5 `shallowRef(value, opts?)`**

### **Signature**

```js
shallowRef(value, opts?) => CallableRef
```

### **Behavior**

Stores the value as-is and marks the ref as shallow (`__rn_isShallowRef`, `__v_isShallow`). It does **not** deep-wrap object assignments into `reactive()` like `ref()` does.

### **Example**

```js
import { shallowRef, watchEffect, nextTick } from "./reactivity.js";

const box = shallowRef({ x: 1 });

watchEffect(() => console.log("box:", box.value));

box.value.x = 2;     // internal mutation: may not trigger by itself
box.value = { x: 3 } // replacement: triggers

await nextTick();
```

> Tip
> Use `shallowRef()` for **class instances**, **DOM nodes**, or objects you don’t want proxied.

---

## **6.4.6 `customRef(factory)`**

### **Signature**

```js
customRef((track, trigger) => ({ get?, set? })) => CallableRef
```

### **Behavior**

* Internally creates a dependency signal `dep = signal(0)` and exposes:

  * `track()` ⇒ reads `dep()`
  * `trigger()` ⇒ increments `dep`
* Your factory may return `{ get, set }` functions to control storage.
* The returned callable ref:

  * calls `track()` on read
  * calls your `set()` on write and catches errors
  * exposes `read.trigger = trigger` so `triggerRef()` works

### **Example: debounced ref**

```js
import { customRef, watchEffect } from "./reactivity.js";

const search = customRef((track, trigger) => {
  let v = "";
  let t = null;

  return {
    get() {
      track();
      return v;
    },
    set(next) {
      v = next;
      clearTimeout(t);
      t = setTimeout(() => trigger(), 250);
    }
  };
});

watchEffect(() => {
  console.log("debounced search:", search.value);
});

search.value = "r";
search.value = "ra";
search.value = "raw";
```

### **Example: manual trigger**

```js
import { customRef, triggerRef } from "./reactivity.js";

const r = customRef((track, trigger) => {
  let v = 1;
  return { get: () => (track(), v), set: (n) => { v = n; trigger(); } };
});

r.value = 2;
triggerRef(r); // force notify (works because customRef attaches .trigger):contentReference[oaicite:55]{index=55}
```

---

## **6.4.7 `triggerRef(r)`**

### **Signature**

```js
triggerRef(r) => void
```

### **Behavior**

* If `r` is a function and has `.trigger()`, calls it.
* If `r` is an object and has `.trigger()`, calls it.

This is designed to work with:

* `customRef()` (explicitly attaches `.trigger`)
* signals/refs that expose `.trigger` elsewhere in this module

---

# **6.5 Property Refs**

## **6.5.1 `toRef(obj, key, defaultValue?)`**

### **Signature**

```js
toRef(obj, key, defaultValue?) => ComputedRef
```

### **Behavior**

Returns a **writable computed** whose:

* `get()` returns `obj[key]` (or `defaultValue` if `undefined`)
* `set(v)` assigns `obj[key] = v` when `obj` exists

It passes `{ keepAlive: true }` to computed.

> Note
> `keepAlive: true` matters because computeds in this engine may detach from sources when there are no subscribers unless kept alive. `toRef()` opts into staying connected.

### **Example**

```js
import { reactive, toRef, watchEffect, nextTick } from "./reactivity.js";

const state = reactive({ count: 0 });

const count = toRef(state, "count", 0);

watchEffect(() => console.log("count:", count.value));

state.count++;
await nextTick();
```

---

## **6.5.2 `toRefs(obj)`**

### **Signature**

```js
toRefs(obj) => Record<string, ComputedRef> | Array<ComputedRef>
```

### **Behavior**

Creates a new object/array with the same keys and maps each property to `toRef(obj, key)`.

### **Example**

```js
import { reactive, toRefs } from "./reactivity.js";

const state = reactive({ a: 1, b: 2 });
const { a, b } = toRefs(state);

a.value = 10;
console.log(state.a); // 10
```

---

# **6.6 Watch APIs**

## **6.6.1 `watchEffect(fn, opts?)`**

### **Signature**

```js
watchEffect((onCleanup) => void | (() => void), opts?) => stopFn
```

### **Behavior**

* `opts.flush` default is `"pre"`
* Scheduling:

  * `"pre"` ⇒ high priority
  * `"post"` ⇒ low priority
  * `"sync"` ⇒ synchronous run (and priority normal)
  * `opts.sync === true` also forces sync
* The callback is invoked with an `onCleanup(cb)` function that registers cleanup via the module’s `onCleanup()`

### **Options**

| Option    | Type                                  |     Default | Meaning               | Notes                                   |
| --------- | ------------------------------------- | ----------: | --------------------- | --------------------------------------- |
| `flush`   | `"pre" \| "post" \| "sync" \| string` |     `"pre"` | Scheduler timing      | `"pre"→high`, `"post"→low`, else normal |
| `sync`    | `boolean`                             |     `false` | Force synchronous run | Equivalent to `flush:"sync"`            |
| `onError` | `(err)=>void`                         | `undefined` | Error callback        | Passed into underlying `effect()`       |

### **Example: cleanup with `watchEffect`**

```js
import { ref, watchEffect } from "./reactivity.js";

const enabled = ref(true);

const stop = watchEffect((onCleanup) => {
  if (!enabled.value) return;

  const id = setInterval(() => console.log("tick"), 1000);
  onCleanup(() => clearInterval(id));
});

// later
enabled.value = false;
stop(); // also stops the watcher
```

### **Example: post-flush effect**

```js
import { ref, watchEffect } from "./reactivity.js";

const msg = ref("hello");

watchEffect(() => console.log("pre:", msg.value));
watchEffect(() => console.log("post:", msg.value), { flush: "post" }); // low priority:contentReference[oaicite:68]{index=68}

msg.value = "world";
```

---

## **6.6.2 `watch(source, cb, opts?)`**

### **Signature**

```js
watch(source, (newVal, oldVal, onInvalidate) => void, opts?) => stopFn
```

### **Supported `source` shapes**

* Array of sources: `watch([a, b, () => c], cb)` (each element read via `_readSource`)
* Function: `watch(() => expr, cb)`
* Ref/signal: `watch(myRef, cb)`
* Plain object: `watch(obj, cb)` (deep-default behavior described below)

### **Deep behavior**

If `source` is a plain object (not array, not function, not ref), **deep defaults to `true`**.

Deep traversal is implemented in `_traverse()` and supports:

* objects / arrays
* `Map` and `Set` (walks keys+values)

### **Invalidation**

Inside `cb(newVal, oldVal, onInvalidate)` you can call `onInvalidate(fn)` to register cleanup. The watcher runs and clears the previous cleanup before running the callback again.

### **Callback tracking**

The callback is invoked inside `untrack()` so reads **inside** the callback do not create new dependencies.

### **Options**

| Option      | Type                                  |     Default | Meaning                          | Notes                                             |
| ----------- | ------------------------------------- | ----------: | -------------------------------- | ------------------------------------------------- |
| `flush`     | `"pre" \| "post" \| "sync" \| string` |     `"pre"` | Scheduler timing                 | `"post"` uses `nextTick(job)` for callback timing |
| `sync`      | `boolean`                             |     `false` | Force sync run                   | Same rule as watchEffect                          |
| `deep`      | `boolean`                             |     depends | Deep traversal                   | Defaults `true` for plain-object sources          |
| `equals`    | `(a,b)=>boolean`                      | `Object.is` | Change comparator                | Arrays are compared per-element using this        |
| `immediate` | `boolean`                             |     `false` | Call cb immediately on first run | Uses previous value `undefined` on first call     |
| `once`      | `boolean`                             |     `false` | Auto-stop after first callback   | Stops inside job                                  |
| `onError`   | `(err)=>void`                         | `undefined` | Error callback                   | Routed through error handler                      |

### **Example: watch a ref**

```js
import { ref, watch } from "./reactivity.js";

const n = ref(0);

watch(n, (value, old) => {
  console.log("changed:", old, "=>", value);
});

n.value = 1;
n.value = 2;
```

### **Example: watch multiple sources**

```js
import { ref, watch } from "./reactivity.js";

const a = ref(1);
const b = ref(2);

watch([a, b], ([na, nb], [oa, ob]) => {
  console.log("a:", oa, "=>", na, "b:", ob, "=>", nb);
});

a.value = 10;
b.value = 20;
```

### **Example: deep-by-default object watch**

```js
import { reactive, watch } from "./reactivity.js";

const state = reactive({ user: { name: "Ada" } });

// deep defaults true for plain objects (source is object):contentReference[oaicite:85]{index=85}
watch(state, () => {
  console.log("state changed (deep)");
});

state.user.name = "Grace";
```

> Warning
> Deep watchers can be expensive (see §6.10). Prefer `watch(() => state.user.name, cb)` when you can.

---

## **6.6.3 `watchPostEffect()` and `watchSyncEffect()`**

### **Signatures**

```js
watchPostEffect(fn, opts?) => stopFn
watchSyncEffect(fn, opts?) => stopFn
```

These simply call `watchEffect()` with `flush:"post"` or `flush:"sync"`.

---

# **6.7 React‑Like Hooks**

> Note
> These are convenience wrappers for folks coming from React. They do not imply a React reconciliation model.

## **6.7.1 `useState(initial, opts?)`**

### **Signature**

```js
useState(initial, opts?) => [signalFn, setState]
```

* If `initial` is a function, it’s called once to produce the initial value.
* Returns a signal and a `setState(v)` wrapper that calls `.set(v)`.

### **Example**

```js
import { useState, watchEffect } from "./reactivity.js";

const [count, setCount] = useState(0);

watchEffect(() => console.log("count:", count()));

setCount(v => v + 1);
setCount(10);
```

---

## **6.7.2 `useReducer(reducer, initialArg, init?, opts?)`**

### **Signature**

```js
useReducer(reducer, initialArg, init?, opts?) => [signalFn, dispatch]
```

* If `init` is provided, it’s called as `init(initialArg)` to compute initial state.
* `dispatch(action)` runs `reducer(prev, action)` via signal functional set.

### **Example**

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

---

## **6.7.3 `useRef(initialValue)` (not reactive)**

### **Signature**

```js
useRef(initialValue) => { current: any }
```

Returns a stable box; the module explicitly notes this is **not reactive**.

### **Example**

```js
import { useRef } from "./reactivity.js";

const elRef = useRef(null);
elRef.current = document.querySelector("#app");
```

---

## **6.7.4 `useMemo(factory, deps?, opts?)` and `useCallback(fn, deps?, opts?)`**

### **Signatures**

```js
useMemo(factory, deps?, opts?) => computedFn
useCallback(fn, deps?, opts?) => computedFn  // returns memoized fn
```

* `useMemo` is a `computed()` that reads each dep via `_readSource(dep)` so dependency tracking happens.
* `useCallback` is `useMemo(() => fn, deps, opts)`.

### **Example**

```js
import { ref, useMemo, watchEffect } from "./reactivity.js";

const price = ref(10);
const qty = ref(2);

const total = useMemo(() => price.value * qty.value, [price, qty]);

watchEffect(() => console.log("total:", total()));
price.value = 12;
```

---

## **6.7.5 `useEffect(fn, deps?, opts?)`**

### **Signature**

```js
useEffect(fn, deps?, opts?) => stopFn
```

Two modes:

1. **Deps array mode**
   Uses `watch(() => deps.map(_readSource), cb, { immediate:true, flush:"post", ...opts })`.

* Callback body is executed inside `untrack()` so it doesn’t create dependencies.
* Cleanup is registered via `onInvalidate()` if `fn()` returns a function.

2. **No deps array**
   Falls back to `effect(fn, { priority:"low", ...opts })` (fine-grained effect).

### **Example: deps array (React-ish)**

```js
import { ref, useEffect } from "./reactivity.js";

const id = ref(1);

useEffect(() => {
  console.log("fetch for id:", id.value);
  return () => console.log("cleanup for id:", id.value);
}, [id]);

id.value = 2;
```

### **Example: no deps array (fine-grained)**

```js
import { ref, useEffect } from "./reactivity.js";

const a = ref(1);
const b = ref(2);

// tracks a+b reads inside fn, scheduled low priority:contentReference[oaicite:98]{index=98}
useEffect(() => {
  console.log("sum:", a.value + b.value);
});

a.value = 10;
```

---

## **6.7.6 `useLayoutEffect(fn, deps?, opts?)`**

### **Signature**

```js
useLayoutEffect(fn, deps?, opts?) => stopFn
```

* With deps array: uses `watch(..., { immediate:true, flush:"sync", ...opts })`.
* Without deps: `effect(fn, { sync:true, priority:"high", ...opts })`.

### **Example**

```js
import { ref, useLayoutEffect } from "./reactivity.js";

const w = ref(0);

useLayoutEffect(() => {
  // sync effect: runs immediately on changes
  console.log("layout width:", w.value);
}, [w]);

w.value = 320;
```

---

## **6.7.7 `useTransition()` and `useTransitionState()`**

### **`useTransition()`**

```js
useTransition() => [pendingSignal, start]
```

* `pending` is a signal boolean
* `start(fn)` sets `pending=true`, runs `fn()` inside `startTransition()`, then clears `pending` on **scheduler idle** via `nextTick()`.

### **`useTransitionState()`**

```js
useTransitionState() => [stateSignal, start]
```

* `state` is a signal string `"idle" | "pending"`
* `start(fn)` sets `"pending"`, runs `fn()` inside `startTransition()`, then sets `"idle"` immediately after `fn()` returns (it does **not** wait for idle).

> Tip
> Use `useTransition()` when you want “pending” to reflect *actual flush completion*. Use `useTransitionState()` for a simpler “wrap this work in a transition” flag.

---

# **6.8 Recipes (8 Real‑World Patterns)**

## **6.8.1 Recipe 1 — Use `ref()` for deep reactive objects**

**Scenario:** You want a single value holder that can contain a nested object and still trigger watchers when nested properties change.

```js
import { ref, watchEffect, nextTick } from "./reactivity.js";

const user = ref({ profile: { name: "Ada" } });

watchEffect(() => console.log(user.value.profile.name));

user.value.profile.name = "Grace";
await nextTick();
```

**Why it works:** `ref()` deep-wraps object values with `reactive()` on both initial set and future assignments.

**Gotcha:** If you need “mutation-only updates” without replacement, ensure you’re mutating reactive nested state—not swapping non-reactive objects in.

---

## **6.8.2 Recipe 2 — Use `shallowRef()` for DOM nodes / class instances**

**Scenario:** You store non-plain objects that should not be proxied.

```js
import { shallowRef, watchEffect } from "./reactivity.js";

const socketRef = shallowRef(null);

watchEffect(() => {
  console.log("socket ready?", !!socketRef.value);
});

socketRef.value = new WebSocket("wss://example.invalid");
```

**Why:** `shallowRef()` does not deep-wrap values.

---

## **6.8.3 Recipe 3 — Debounced inputs with `customRef()`**

**Scenario:** Update downstream computations only after the user pauses typing.

(See §6.4.6 for the full debounced example.)
**Key point:** your `set()` only calls `trigger()` after the delay.

---

## **6.8.4 Recipe 4 — Bridge reactive objects to refs with `toRefs()`**

**Scenario:** You want to destructure state while preserving reactivity.

```js
import { reactive, toRefs, watchEffect } from "./reactivity.js";

const state = reactive({ a: 1, b: 2 });
const { a, b } = toRefs(state);

watchEffect(() => console.log(a.value, b.value));

state.a = 10;
b.value = 99;
```

**Why:** `toRefs()` returns `toRef()` wrappers for every key.

---

## **6.8.5 Recipe 5 — Prefer `watch(() => expr)` over deep object watch**

**Scenario:** You watched an object and now everything triggers constantly.

```js
import { reactive, watch } from "./reactivity.js";

const state = reactive({ user: { name: "Ada", age: 10 } });

// precise:
watch(() => state.user.name, (name) => {
  console.log("name changed:", name);
});
```

**Why:** plain-object `watch(state, cb)` defaults `deep:true` and deep traversal reads many properties.

---

## **6.8.6 Recipe 6 — Cleanup/invalidation in `watch()`**

**Scenario:** Cancel in-flight async work when inputs change.

```js
import { ref, watch } from "./reactivity.js";

const query = ref("raw");
let controller = null;

watch(query, async (q, _old, onInvalidate) => {
  controller?.abort();
  controller = new AbortController();

  onInvalidate(() => controller.abort());

  // pretend fetch:
  console.log("search:", q, "signal.aborted?", controller.signal.aborted);
});
```

**Why:** `watch()` explicitly supports cleanup via `onInvalidate`, and runs cleanup before the next callback.

---

## **6.8.7 Recipe 7 — React-ish `useEffect([deps])` for “don’t track inside” semantics**

**Scenario:** You want an effect that re-runs only when listed deps change, and the body should not create reactive deps.

```js
import { ref, useEffect } from "./reactivity.js";

const id = ref(1);
const verbose = ref(false);

useEffect(() => {
  // reading verbose here will NOT add deps in deps-array mode
  console.log("load id:", id.value, "verbose?", verbose.value);
}, [id]);

verbose.value = true; // does not retrigger
id.value = 2;         // retriggers
```

**Why:** deps-array mode is implemented via `watch(() => deps.map(...))` and runs body in `untrack()`.

---

## **6.8.8 Recipe 8 — Pending UI flags with `useTransition()`**

**Scenario:** Show a spinner while low-priority reactive work settles.

```js
import { ref, useTransition, watchEffect, nextTick } from "./reactivity.js";

const items = ref([]);
const [pending, start] = useTransition();

watchEffect(() => {
  console.log("pending:", pending.value, "items:", items.value.length);
});

start(() => {
  // pretend big update
  items.value = Array.from({ length: 10_000 }, (_, i) => i);
});

// pending flips false when scheduler reaches idle via nextTick:contentReference[oaicite:111]{index=111}
await nextTick();
```

---

# **6.9 Performance Characteristics (What’s Hot, What’s Not)**

## **Deep watch cost**

* Deep watch traverses the full reachable object graph (including Map/Set contents) via `_traverse()`.
* This is **O(size of graph)** per evaluation.

**Prefer:**

* `watch(() => state.user.name, cb)`
* `watch([a, b, c], cb)` (per-element compare)

## **Deps-array hooks cost**

* `useEffect(fn, deps)` builds a deps array via `deps.map(...)` each run ⇒ **O(n deps)**.

## **Transition flags**

* `useTransition()` waits for idle via `nextTick()` before clearing pending—great for correctness, but pending can stay true for long-running work.

---

# **6.10 Debugging & Troubleshooting**

| Symptom                                                       | Likely cause                                                                 | Fix                                                                                                      |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `watch(state, cb)` fires “too often”                          | Deep is default `true` for plain-object sources                              | Use `watch(() => state.someLeaf, cb)` or `watch(state, cb, { deep:false })`                              |
| `isRef({ value: 1 })` is `true` (unexpected)                  | `isRef()` treats any object with own `value` as ref-like                     | Avoid using `value` as a plain-data field when mixing with `isRef`/unref helpers; prefer structured keys |
| `useEffect(fn, [deps])` doesn’t react to reads inside `fn`    | deps-array mode runs `fn` inside `untrack()` and depends only on listed deps | Add the missing dependency to the deps array, or use `useEffect(fn)` (fine-grained mode)                 |
| `useTransitionState()` goes `"idle"` before UI updates finish | It sets `"idle"` immediately after `fn()` returns (no idle wait)             | Use `useTransition()` when you need pending to reflect scheduler idle                                    |
| Cleanup not running in `watch()`                              | You forgot to call `onInvalidate(fn)`                                        | Register cleanup using the third callback argument; `watch()` runs cleanup before next callback          |

> Tip
> If you need deterministic “after everything flushed” timing, use `nextTick()` from this module; it resolves once the scheduler reaches idle.

---

# **6.11 Security & Safety Notes**

* The APIs in this chapter execute user-provided functions (`watchEffect`, `watch`, hook callbacks). Treat them as privileged code.
* Be careful with generic “ref detection” (`isRef`) in mixed-trust environments: any object with an own `value` property is considered ref-like, which can lead to unintended `.value` reads/writes if you pass arbitrary objects through unwrapping utilities.

---

# **6.12 Summary**

In `reactivity.js`, the compatibility layer gives you:

* Vue-like refs as **callable** values (`ref`, `shallowRef`, `customRef`) with `.value` accessors
* Vue-like observation (`watchEffect`, `watch`) with flush timing mapped onto the scheduler lanes
* React-like convenience hooks that wrap the same primitives—especially the two-mode `useEffect` design
* Transitions with idle-aware pending state via `useTransition()`

---

Reply: **“Begin Chapter 7”** to continue.

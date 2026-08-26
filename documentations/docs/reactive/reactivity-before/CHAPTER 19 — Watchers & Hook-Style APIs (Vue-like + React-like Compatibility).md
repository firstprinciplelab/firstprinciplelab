# **RawNode Reactive — `reactivity.js` Documentation**

## **CHAPTER 19 — Watchers & Hook-Style APIs (Vue-like + React-like Compatibility)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **19.1 Purpose**

`reactivity.js` includes an **additive compatibility layer** that makes RawNode Reactive feel familiar if you’ve used Vue 3 (`watch`, `watchEffect`, refs) or React (`useState`, `useEffect`, `useMemo`, transitions).

This chapter documents:

* **Vue-like watchers**: `watchEffect()`, `watch()`, and the `watchPostEffect()` / `watchSyncEffect()` wrappers. 
* **React-like hook shapes** (not React): `useState()`, `useReducer()`, `useRef()`, `useMemo()`, `useCallback()`, `useEffect()`, `useLayoutEffect()`, `useTransition()`, `useTransitionState()`. 

> Note
> These APIs are just convenience wrappers over the core primitives (`signal`, `computed`, `effect`, `startTransition`, and scheduler behavior). They **do not** introduce a component re-render loop.

---

# **19.2 Mental Model**

Watchers and hooks are built on top of **effects** and the scheduler.

## **Key ideas**

### **A) `watchEffect(fn)`**

* Runs an internal `effect()` that **tracks reactive reads** inside your callback.
* Your callback receives an `onCleanup()` registrar (Vue-like), and may also return a cleanup function. 

### **B) `watch(source, cb)`**

* Runs an internal `effect()` that reads the “source value”.
* Compares old/new values; if “changed”, calls your `cb(newVal, oldVal, onInvalidate)`.
* Supports:

  * **flush timing** (`pre`, `post`, `sync`)
  * **deep traversal** (including Maps/Sets)
  * **invalidation cleanup** (`onInvalidate(fn)`) 

### **C) React-like “hooks”**

They are convenience functions that return:

* a signal (state)
* plus a setter/dispatcher/runner built using the watcher/effect primitives. 

## **Flow diagram**

```
source changes ──▶ internal effect re-runs
                    │
                    ├─ watchEffect(): run user fn (tracks dependencies)
                    │        └─ onCleanup() registers cleanup on the effect
                    │
                    └─ watch(): compute "v"
                              ├─ deep? traverse(v) to track nested reads
                              ├─ compare oldValue vs v
                              └─ if changed:
                                   runCb(v, oldValue)
                                     ├─ cleanup invalidation
                                     └─ cb(v, prev, onInvalidate)
```

---

# **19.3 API Surface (This Chapter)**

| Export               | Type     | Purpose                                                 | Stable?     |
| -------------------- | -------- | ------------------------------------------------------- | ----------- |
| `watchEffect`        | function | Fine-grained reactive side effects (Vue-like)           | ✅ Confirmed |
| `watch`              | function | Watch a source, run callback on change (Vue-like)       | ✅ Confirmed |
| `watchPostEffect`    | function | `watchEffect` with `{ flush: "post" }`                  | ✅ Confirmed |
| `watchSyncEffect`    | function | `watchEffect` with `{ flush: "sync" }`                  | ✅ Confirmed |
| `useState`           | function | `[signal, setState]`                                    | ✅ Confirmed |
| `useReducer`         | function | `[signal, dispatch]` with reducer                       | ✅ Confirmed |
| `useRef`             | function | `{ current }` stable box (non-reactive)                 | ✅ Confirmed |
| `useMemo`            | function | computed memoization with dependency list               | ✅ Confirmed |
| `useCallback`        | function | memoized callback (via `useMemo`)                       | ✅ Confirmed |
| `useEffect`          | function | effect, or dep-array watch (React-ish)                  | ✅ Confirmed |
| `useLayoutEffect`    | function | sync-ish effect, or dep-array watch with flush `"sync"` | ✅ Confirmed |
| `useTransition`      | function | pending signal + transition wrapper                     | ✅ Confirmed |
| `useTransitionState` | function | `"idle"/"pending"` state + transition wrapper           | ✅ Confirmed |

---

# **19.4 `watchEffect(fn, opts)`**

## **Signature**

```js
watchEffect(fn, opts?)
```

## **What it does**

Creates an internal `effect()` that:

* runs your `fn()`
* tracks reactive reads inside `fn()`
* supports cleanup registration using the Vue-style `onCleanup(cb)` function argument
* also supports returning a cleanup function from `fn()` (which is registered via `onCleanup`) 

## **Parameters**

### `fn`

* **Type:** `(onCleanup: (cb: Function) => void) => (void | Function)`
* Your function is called with an `onCleanup()` helper:

  * `onCleanup(cb)` registers cleanup onto the currently-running effect via `onCleanup()` internally. 
* If `fn` **returns a function**, it is also registered as cleanup. 

### `opts` (optional)

Controls scheduling + error routing.

| Option    | Type                                  |     Default | Meaning                                     | Notes                                                                                                                     |
| --------- | ------------------------------------- | ----------: | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `flush`   | `"pre" \| "post" \| "sync" \| string` |     `"pre"` | Chooses priority + initial sync behavior    | `"pre"` → high priority, `"post"` → low priority, other → normal priority. `"sync"` also forces initial synchronous run.  |
| `sync`    | boolean                               |     `false` | Forces effect initial run to be synchronous | Also implied when `flush === "sync"`.                                                                                     |
| `onError` | `(err) => void`                       | `undefined` | Error handler for this watcher              | Routed through the shared error funnel.                                                                                   |

## **Return value**

* **Type:** `() => void`
* A disposer (stop function) returned by `effect()`. 

> Tip
> The returned stop function is safe to call more than once in practice because cleanup/unsubscribe are wrapped in `try { … } catch {}` and deps are cleared. 

## **Examples**

### **Example A — Basic `watchEffect`**

```js
import { signal, watchEffect } from "./reactivity.js";

const count = signal(0);

const stop = watchEffect(() => {
  console.log("count is:", count());
});

count.set(1); // schedules watcher
count.set(2);

// later
stop();
```

### **Example B — Cleanup with `onCleanup`**

```js
import { signal, watchEffect } from "./reactivity.js";

const query = signal("hello");

const stop = watchEffect((onCleanup) => {
  const q = query();

  const id = setTimeout(() => {
    console.log("Pretend fetch for:", q);
  }, 250);

  // If query changes before timeout fires, cancel the old one.
  onCleanup(() => clearTimeout(id));
});

query.set("world"); // cancels previous timeout, schedules new one
stop();
```

> Warning
> `watchEffect` tracks reads inside your callback. If you use `untrack()` or `peek()` around reads, it will **not** subscribe to those values.

---

# **19.5 `watch(source, cb, opts)`**

## **Signature**

```js
watch(source, cb, opts?)
```

## **What it does**

`watch()` creates an internal effect that:

1. Computes a “current value” from `source`
2. Optionally **deep-traverses** that value (so nested changes trigger re-run)
3. Compares against `oldValue`
4. If changed, runs your callback `cb(newVal, oldVal, onInvalidate)` 

## **Source forms supported**

The internal `getValue()` logic supports:

* **Array source:** each item is read via `_readSource(item)`
* **Function source:** called directly (`source()`)
* **Ref/signal source:** unwrapped via `unref(source)`
* **Anything else:** treated as a constant value 

> Note
> `_readSource(s)` reads functions by calling them; otherwise it uses `unref(s)`. 

## **Callback signature**

```ts
cb(newValue, oldValue, onInvalidate)
```

* `oldValue` is `undefined` on the very first run if `immediate: true` is used. 
* `onInvalidate(fn)` registers a cleanup function that is called before the next callback runs. 

## **Options**

| Option      | Type                                  |     Default | Meaning                                        | Notes                                                                                |
| ----------- | ------------------------------------- | ----------: | ---------------------------------------------- | ------------------------------------------------------------------------------------ |
| `flush`     | `"pre" \| "post" \| "sync" \| string` |     `"pre"` | Priority + timing style                        | `"post"` schedules callback job via `nextTick(job)`.                                 |
| `sync`      | boolean                               |     `false` | Initial run uses sync effect run               | Same caveat as effects: updates still schedule through the scheduler.                |
| `deep`      | boolean                               | *heuristic* | Whether to deep-traverse `v`                   | Defaults to `true` when `source` is a non-array, non-ref object and not a function.  |
| `equals`    | `(a,b)=>boolean`                      | `Object.is` | Equality comparator                            | Used for array element compare + non-deep comparisons.                               |
| `immediate` | boolean                               |     `false` | Call `cb()` immediately after first value read | First call receives `oldValue === undefined`.                                        |
| `once`      | boolean                               |     `false` | Auto-stop after first callback run             | Implemented in callback job.                                                         |
| `onError`   | `(err)=>void`                         | `undefined` | Error handler                                  | Routed through shared funnel.                                                        |

## **Return value**

* **Type:** `() => void`
* Stops the internal effect (same shape as `effect()` disposer). 

## **Examples**

### **Example A — Watch a signal**

```js
import { signal, watch } from "./reactivity.js";

const count = signal(0);

const stop = watch(
  count, // isRef(...) => unref(...) path
  (next, prev) => {
    console.log("count changed:", prev, "→", next);
  }
);

count.set(1);
count.set(2);

stop();
```

### **Example B — Multi-source watch (array form)**

```js
import { signal, computed, watch } from "./reactivity.js";

const a = signal(1);
const b = signal(2);
const sum = computed(() => a() + b());

const stop = watch(
  [a, b, sum],
  ([na, nb, nsum], [oa, ob, osum]) => {
    console.log({ na, nb, nsum, oa, ob, osum });
  }
);

a.set(10);
b.set(20);

stop();
```

### **Example C — Deep watch on a reactive object**

Deep defaults to `true` when `source` is a plain object (and not a ref/array/function). 

```js
import { reactive, watch } from "./reactivity.js";

const state = reactive({ user: { name: "Ada" } });

// Because source is an object (not array/ref/function), deep defaults on.
const stop = watch(
  state,
  (next, prev) => {
    console.log("state changed (deep):", next.user.name);
  }
);

state.user.name = "Grace"; // triggers via traversal tracking

stop();
```

### **Example D — Post-flush callback (`flush: "post"`)**

When `flush === "post"`, the callback job is scheduled using `nextTick(job)`. 

```js
import { signal, watch, nextTick } from "./reactivity.js";

const s = signal(0);

watch(
  s,
  async (next) => {
    console.log("post watcher saw:", next);
    await nextTick(); // resolves after scheduler reaches idle
    console.log("scheduler idle after watcher");
  },
  { flush: "post" }
);

s.set(1);
```

---

# **19.6 Convenience wrappers**

## **`watchPostEffect(fn, opts)`**

Equivalent to:

```js
watchEffect(fn, { ...opts, flush: "post" })
```



## **`watchSyncEffect(fn, opts)`**

Equivalent to:

```js
watchEffect(fn, { ...opts, flush: "sync" })
```



### Example — “post” logging

```js
import { signal, watchPostEffect } from "./reactivity.js";

const s = signal(0);

watchPostEffect(() => {
  console.log("post-ish:", s());
});

s.set(1);
```

> Note
> In this engine, “sync” / “pre” / “post” map to **priority + initial run sync** through `effect()` options. 

---

# **19.7 React-Like Hook APIs (Not React)**

These are familiar shapes built on RawNode Reactive primitives. The file explicitly describes them as “React-like hooks (not React; just familiar shapes)”. 

---

## **19.7.1 `useState(initial, opts)`**

### Signature

```js
useState(initial, opts?)
```

### Behavior

* If `initial` is a function, it is executed once to compute the initial value.
* Returns a tuple: `[signal, setState]`
* `setState(v)` calls `signal.set(v)` directly. 

### Example

```js
import { useState, watchEffect } from "./reactivity.js";

const [count, setCount] = useState(() => 0);

watchEffect(() => console.log("count:", count()));

setCount(1);
setCount((n) => n + 1);
```

---

## **19.7.2 `useReducer(reducer, initialArg, init, opts)`**

### Signature

```js
useReducer(reducer, initialArg, init?, opts?)
```

### Behavior

* Computes initial state:

  * if `init` is a function → `init(initialArg)`
  * else → `initialArg`
* Returns `[signal, dispatch]`
* `dispatch(action)` updates state via `signal.set(prev => reducer(prev, action))` 

### Example

```js
import { useReducer, watchEffect } from "./reactivity.js";

function reducer(state, action) {
  if (action.type === "inc") return state + 1;
  if (action.type === "add") return state + action.value;
  return state;
}

const [count, dispatch] = useReducer(reducer, 0);

watchEffect(() => console.log("count:", count()));

dispatch({ type: "inc" });
dispatch({ type: "add", value: 10 });
```

---

## **19.7.3 `useRef(initialValue)`**

### Signature

```js
useRef(initialValue)
```

### Behavior

Returns a stable, **non-reactive** box:

```js
{ current: initialValue }
```



> Warning
> `useRef()` does not trigger reactive updates. If you need reactivity, use `signal()` / `ref()` instead.

---

## **19.7.4 `useMemo(factory, deps, opts)`**

### Signature

```js
useMemo(factory, deps?, opts?)
```

### Behavior

* Implemented as a `computed()` that:

  * reads each dep via `_readSource(dep)`
  * returns `factory()` output
* Returns a **computed ref** (callable getter). 

### Example

```js
import { useState, useMemo, watchEffect } from "./reactivity.js";

const [a, setA] = useState(2);
const [b, setB] = useState(3);

const product = useMemo(() => a() * b(), [a, b]);

watchEffect(() => console.log("product:", product()));

setA(10);
setB(20);
```

---

## **19.7.5 `useCallback(fn, deps, opts)`**

### Signature

```js
useCallback(fn, deps?, opts?)
```

### Behavior

Alias to:

```js
useMemo(() => fn, deps, opts)
```



### Example

```js
import { signal, useCallback } from "./reactivity.js";

const enabled = signal(true);

const handler = useCallback(
  () => console.log("clicked; enabled =", enabled()),
  [enabled]
);

// handler is a computed; call handler() to get the function
handler()();
```

---

## **19.7.6 `useEffect(fn, deps?, opts?)`**

### Signature

```js
useEffect(fn, deps?, opts?)
```

### Two modes

#### **A) Dependency-array mode**

If `deps` is an array:

* Uses `watch(() => deps.map(_readSource), ...)`
* Forces `{ immediate: true, flush: "post" }` by default (then merges `opts`)
* Runs `fn()` inside `untrack()`, so reads in `fn()` **do not** become reactive dependencies.
* If `fn()` returns a function, it’s registered via `onInvalidate(ret)` cleanup. 

#### **B) Fine-grained mode (no deps array)**

If `deps` is not an array:

* Uses `effect(fn, null, { priority: "low", ...opts })` 

### Example — deps-array mode

```js
import { useState, useEffect } from "./reactivity.js";

const [id, setId] = useState(1);

const stop = useEffect(() => {
  console.log("runs when id changes:", id());
  return () => console.log("cleanup for id =", id());
}, [id]);

setId(2);
stop();
```

### Example — fine-grained mode

```js
import { signal, useEffect } from "./reactivity.js";

const a = signal(1);
const b = signal(2);

useEffect(() => {
  // fine-grained: reads inside are tracked
  console.log("sum:", a() + b());
});

a.set(10);
b.set(20);
```

---

## **19.7.7 `useLayoutEffect(fn, deps?, opts?)`**

### Signature

```js
useLayoutEffect(fn, deps?, opts?)
```

### Behavior

* If `deps` is an array:

  * uses `watch(..., { immediate: true, flush: "sync" })` (merged with opts) 
* Else:

  * uses `effect(fn, null, { sync: true, priority: "high", ...opts })` 

### Example

```js
import { signal, useLayoutEffect } from "./reactivity.js";

const size = signal(0);

useLayoutEffect(() => {
  console.log("layout-ish update:", size());
}, [size], { /* extra opts */ });

size.set(100);
```

---

## **19.7.8 `useTransition()`**

### Signature

```js
useTransition() -> [pendingSignal, start]
```

### Behavior

* `pending` is a `signal(false)`
* `start(fn)`:

  * sets `pending` true
  * runs `fn` inside `startTransition(...)`
  * sets `pending` false on `nextTick(...)` (i.e., after the scheduler reaches idle) 

### Example — show “pending” during an expensive action

```js
import { watchEffect, useTransition } from "./reactivity.js";

const [pending, start] = useTransition();

watchEffect(() => {
  console.log("pending =", pending());
});

start(() => {
  // do work that schedules reactive updates
  // (example: multiple signal sets, or async logic that triggers effects)
});
```

---

## **19.7.9 `useTransitionState()`**

### Signature

```js
useTransitionState() -> [stateSignal, start]
```

### Behavior

* `state` is a `signal("idle")`
* `start(fn)` sets:

  * `"pending"` before running
  * runs `fn` inside `startTransition`
  * sets `"idle"` after `fn()` returns (synchronously inside the transition wrapper) 

### Example

```js
import { watchEffect, useTransitionState } from "./reactivity.js";

const [state, start] = useTransitionState();

watchEffect(() => console.log("transition state:", state()));

start(() => {
  // update signals / kick off work
});
```

---

# **19.8 Recipes (Patterns You’ll Actually Use)**

## **Recipe 1 — Debounced watcher with `onInvalidate`**

```js
import { signal, watch } from "./reactivity.js";

const query = signal("");

watch(query, (q, _prev, onInvalidate) => {
  const id = setTimeout(() => {
    console.log("debounced query:", q);
  }, 300);

  onInvalidate(() => clearTimeout(id));
});

query.set("r");
query.set("ra");
query.set("raw");
query.set("rawnode");
```

**Why it works:** each change invalidates the previous timeout before the callback’s body is allowed to “commit”.

---

## **Recipe 2 — Cancel stale async work (manual token)**

```js
import { signal, watch } from "./reactivity.js";

const userId = signal(1);

let token = 0;

watch(userId, async (id, _prev, onInvalidate) => {
  const myToken = ++token;
  let cancelled = false;

  onInvalidate(() => { cancelled = true; });

  // pretend async delay
  await new Promise(r => setTimeout(r, 200));

  if (cancelled || myToken !== token) return;
  console.log("load user:", id);
});
```

**Best practice:** always model cancellation explicitly when your callback schedules asynchronous work.

---

## **Recipe 3 — “Post flush” side effects**

Use `{ flush: "post" }` when you want to *coalesce* bursts of changes and act after the reactive queue calms down. The implementation uses `nextTick(job)` when flush is `"post"`. 

```js
import { signal, watch } from "./reactivity.js";

const value = signal(0);

watch(
  value,
  (v) => console.log("post watcher:", v),
  { flush: "post" }
);

value.set(1);
value.set(2);
value.set(3);
```

---

## **Recipe 4 — Derive + react with `useMemo`**

```js
import { useState, useMemo, watchEffect } from "./reactivity.js";

const [qty, setQty] = useState(2);
const [price, setPrice] = useState(10);

const total = useMemo(() => qty() * price(), [qty, price]);

watchEffect(() => {
  console.log("total =", total());
});

setQty(5);
setPrice(12);
```

---

## **Recipe 5 — UI-friendly “pending” state**

`useTransition()` sets `pending` back to `false` when the scheduler becomes idle via `nextTick(...)`. 

```js
import { signal, watchEffect, useTransition } from "./reactivity.js";

const result = signal(null);
const [pending, start] = useTransition();

watchEffect(() => {
  console.log("pending:", pending(), "result:", result());
});

start(() => {
  // simulate staged updates
  result.set("step 1");
  result.set("step 2");
  result.set("done");
});
```

---

# **19.9 Performance Notes**

## **Deep watch cost**

When `deep` is enabled, `watch()` calls `_traverse(v)` which:

* walks arrays element-by-element
* iterates Maps/Sets
* walks object keys recursively
* uses a `seen` set to avoid cycles 

That means deep-watching a large object graph is **O(size of graph)** per reactive re-run.

> Tip
> Prefer:
>
> * a fine-grained `watchEffect()` that reads only what you need
> * or a `watch(() => state.some.narrow.path, ...)` source function
>   …instead of deep-watching an entire store.

## **Array source comparison**

Array sources use **element-level comparison** with your `equals` function. 

That’s typically cheap, but be mindful if your array is large and changes frequently.

---

# **19.10 Debugging & Troubleshooting**

| Symptom                          | Likely Cause                                                                   | Fix                                                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `watchEffect` doesn’t re-run     | You used `untrack()` / `peek()` around reads                                   | Remove untracking or move it inside non-reactive parts                                               |
| `watch(source, cb)` never fires  | Your `source` is a constant value (no reactive reads)                          | Use a ref/signal, a getter function, or an array of reactive sources                                 |
| Cleanup never runs               | You didn’t register cleanup via `onInvalidate` / returned function             | Use `onInvalidate(fn)` in `watch`, or `onCleanup(fn)` / return a function in `watchEffect`           |
| “post” watcher feels delayed     | `flush: "post"` schedules via `nextTick(job)`                                  | Use default `"pre"` or call logic directly if needed                                                 |
| Errors disappear                 | Errors are funneled through shared handler and swallowed from breaking runtime | Provide `opts.onError`, or install an error plugin hook; otherwise it falls back to `console.error`  |
| `useRef` doesn’t trigger updates | It’s a non-reactive stable box                                                 | Use `signal()` / `ref()` for reactive values                                                         |

---

# **19.11 Security & Safety Notes**

These APIs don’t touch the DOM directly. The main risks are **side-effect hazards**:

* **Leaks** from timers, subscriptions, or async work without cleanup
  → Always use `onInvalidate()` / `onCleanup()` for teardown. 
* **Unhandled exceptions** inside callbacks
  → Provide `opts.onError` to keep failures contained and observable. Errors route through the shared error funnel (plugins → `onError` → console fallback). 

---

# **19.12 Summary**

In `reactivity.js`, watchers and hook-style APIs give you **ergonomic** ways to connect side-effects to reactive state:

* `watchEffect()` = fine-grained reactive side effects with cleanup support. 
* `watch()` = value-oriented change detection with flush, deep traversal, and invalidation. 
* Hook-style helpers (`useState`, `useEffect`, transitions) are **thin wrappers** over the same engine. 

---

# 🎉 **CHAPTER 19 COMPLETE**

Reply: **“Begin Chapter 20”** to continue.

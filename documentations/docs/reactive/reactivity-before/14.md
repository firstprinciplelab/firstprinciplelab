# **RawNode Reactive — `resources/assets/js/reactive/libs/reactivity.js` Documentation**

## **CHAPTER 14 — Watchers: `watchEffect()`, `watch()`, and Flush Semantics**

*(Production-Grade, Enterprise-Level Documentation)*

---

### Chapter 14 Mini‑TOC

* **14.1** What watchers are (and when you should prefer them over `effect()`)
* **14.2** Mental model: sources, tracking boundaries, and flush timing
* **14.3** Export index (watch APIs)
* **14.4** `watchEffect()` — API + behavior
* **14.5** `watch()` — API + behavior (deep, equals, immediate, once, invalidate cleanup)
* **14.6** `watchPostEffect()` / `watchSyncEffect()` — convenience wrappers
* **14.7** Deep watching internals: `_traverse()` and what it really tracks
* **14.8** Recipes (real-world patterns)
* **14.9** Edge cases & gotchas
* **14.10** Performance notes
* **14.11** Summary

---

# **14.1 What Watchers Are**

This module provides **Vue-like watchers** on top of the same fine‑grained graph engine that powers `signal()`, `computed()`, and `effect()`.

Watchers give you two distinct tools:

* **`watchEffect(fn, opts?)`**
  Runs `fn` and **tracks whatever reactive reads happen inside**. Re-runs when any of those dependencies change. ✅ Confirmed. 

* **`watch(source, cb, opts?)`**
  Tracks a **specific source** and calls `cb(newValue, oldValue, onInvalidate)` when it changes. The callback is executed **inside `untrack()`**, so reads in `cb` do not accidentally become dependencies. ✅ Confirmed. 

> Tip
> If you already know exactly what should trigger the reaction, prefer `watch()` (explicit and stable).
> If you want “track whatever I touch” behavior, prefer `watchEffect()`.

---

# **14.2 Mental Model: Sources, Tracking Boundaries, and Flush Timing**

### 14.2.1 How `watch()` runs

At a high level, `watch()` is implemented as an internal `effect()` that:

1. **Computes the current value** from `source`
2. Optionally performs **deep traversal** (to subscribe to nested reactive properties)
3. Determines whether the value “changed”
4. If changed, runs `cb()` in an **untracked** context and supports **invalidation cleanup**

✅ Confirmed structure (source reading, optional deep traverse, change detection, callback scheduling). 

### 14.2.2 “Flush” in this implementation (important nuance)

Both `watchEffect()` and `watch()` accept `opts.flush`, but **they do not implement flush in identical ways**:

* **`watchEffect()`** maps flush → **scheduler priority** (and sets a `sync` flag)

  * `flush: "pre"` ⇒ `priority: "high"`
  * `flush: "post"` ⇒ `priority: "low"`
  * anything else ⇒ `priority: "normal"`
  * additionally: `flush: "sync"` (or `opts.sync: true`) makes the *initial* run happen immediately (via `effect(..., { sync: true })`) ✅ Confirmed. 

* **`watch()`** also maps flush → **priority/sync** for the internal effect, **but** it has an extra behavior:

  * If `flush === "post"`, the *callback* is deferred via `nextTick(job)` ✅ Confirmed. 

> Note
> In `watch()`, `flush: "post"` is a true “run after the reactive queue settles” behavior because it uses `nextTick()`.
> In `watchEffect()`, `flush: "post"` is *priority-based* (low lane), not “wait until idle”.

### 14.2.3 Callback tracking boundary (why it matters)

`watch()` runs your callback as:

```js
untrack(() => cb(newVal, oldVal, onInvalidate))
```

✅ Confirmed. 

That means:

* Reads in `cb()` **won’t** add dependencies to the watcher.
* The watcher’s dependencies come from the `source` read (and from deep traversal if enabled).

This prevents the classic “my watcher re-runs because the callback reads other state” problem.

---

# **14.3 Export Index (Watch APIs)**

| Export            | Type                           | Purpose                                                         | Stable?           |
| ----------------- | ------------------------------ | --------------------------------------------------------------- | ----------------- |
| `watchEffect`     | `(fn, opts?) → stop()`         | Auto-tracked side effect runner with cleanup support            | ✅ Exported / used |
| `watch`           | `(source, cb, opts?) → stop()` | Source-based watcher with old/new values + invalidation cleanup | ✅ Exported / used |
| `watchPostEffect` | `(fn, opts?) → stop()`         | `watchEffect()` preset with `flush: "post"`                     | ✅ Exported        |
| `watchSyncEffect` | `(fn, opts?) → stop()`         | `watchEffect()` preset with `flush: "sync"`                     | ✅ Exported        |

✅ Confirmed exports and wrappers. 

---

# **14.4 `watchEffect(fn, opts?)`**

## **14.4.1 Signature**

```js
watchEffect(fn, opts?) → stop()
```

✅ Confirmed. 

* Returns a **stop function** (the disposer returned by the underlying `effect()`).

## **14.4.2 Parameters**

### `fn: (onCleanup) => void | (() => void)`

When run, your function receives a single argument:

* `onCleanup(cb)` — registers a cleanup callback for the current effect run. ✅ Confirmed. 

`fn` may also **return** a cleanup function; it will be registered via `onCleanup(ret)`. ✅ Confirmed. 

### `opts?: { flush?, sync?, onError? }`

`watchEffect()` reads:

* `opts.flush` default `"pre"` ✅ Confirmed. 
* `opts.sync` can force sync behavior (also implied by `flush: "sync"`) ✅ Confirmed. 
* `opts.onError` is forwarded into the underlying effect’s error funnel ✅ Confirmed. 

#### Options table (watchEffect)

| Option    | Type                                  |     Default | Meaning                                                  | Notes                                                |
| --------- | ------------------------------------- | ----------: | -------------------------------------------------------- | ---------------------------------------------------- |
| `flush`   | `"pre" \| "post" \| "sync" \| string` |     `"pre"` | Maps to scheduler `priority` + sets `sync` when `"sync"` | `"pre" → high`, `"post" → low`, otherwise `"normal"` |
| `sync`    | `boolean`                             |     `false` | If `true`, the *initial* run executes immediately        | Implemented via `effect(..., { sync })`              |
| `onError` | `(err) => void`                       | `undefined` | Receives errors from the effect body                     | Forwarded as `{ onError: opts.onError }`             |

> Warning
> `flush: "sync"` here guarantees an immediate *initial* run. It does **not** claim to run every subsequent update in the same call stack as `signal.set()` (updates are still scheduler-driven in this engine).

## **14.4.3 Behavior Summary**

✅ Confirmed behaviors:

* The callback runs inside a reactive `effect`, so **reads are tracked**. 
* Cleanup can be registered either by:

  * calling the `onCleanup()` argument, or
  * returning a function from `fn` (it’s auto-registered). 
* The return value is a **stop/dispose** function. 

## **14.4.4 Examples**

### Example A — Auto-tracked effect with cleanup

```js
import { signal, watchEffect } from "./reactivity.js";

const count = signal(0);

const stop = watchEffect((onCleanup) => {
  const id = setInterval(() => {
    console.log("count =", count());
  }, 250);

  onCleanup(() => clearInterval(id));
});

// later:
stop();
```

What happens:

* The effect tracks `count()` automatically.
* When stopped, the interval is cleared via cleanup.

### Example B — “Post-ish” by priority (low lane)

```js
import { signal, watchEffect } from "./reactivity.js";

const q = signal("");

watchEffect(() => {
  // runs in low priority lane (relative ordering)
  console.log("search:", q());
}, { flush: "post" });
```

This uses low priority scheduling via `flush → priority`. ✅ Confirmed mapping. 

---

# **14.5 `watch(source, cb, opts?)`**

## **14.5.1 Signature**

```js
watch(source, cb, opts?) → stop()
```

✅ Confirmed. 

Returns `stop()`, the disposer from the internal `effect()`. ✅ Confirmed. 

## **14.5.2 Source Forms (critical detail)**

`watch()` computes values like this:

* If `source` is an **Array**, it is treated as a **multi-source list**
  Each element is read using `_readSource()` and the watcher compares arrays by element. ✅ Confirmed. 

* Else if `source` is a **function**, it calls it: `source()` ✅ Confirmed. 

* Else if `source` is a **ref-like**, it uses `unref(source)` ✅ Confirmed. 

* Else it returns `source` as-is ✅ Confirmed. 

> Warning
> If you pass a **plain Array** as `source`, this watcher assumes “watch these N sources”, not “watch this one array value”. That’s by design in this implementation. ✅ Confirmed by the `Array.isArray(source)` branch. 

## **14.5.3 Callback Signature**

```js
cb(newValue, oldValue, onInvalidate) → void
```

* `oldValue` is `undefined` on the first call when `immediate: true` ✅ Confirmed (`prevVal === INIT ? undefined : prevVal`). 
* `onInvalidate(fn)` registers cleanup to run **before the next callback** ✅ Confirmed. 

## **14.5.4 Options**

#### Options table (watch)

| Option      | Type                                  |     Default | Meaning                                                                     | Notes                                                                 |
| ----------- | ------------------------------------- | ----------: | --------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `flush`     | `"pre" \| "post" \| "sync" \| string` |     `"pre"` | Controls internal effect priority; `"post"` defers callback to `nextTick()` | `priority` derived from flush and `"post"` uses `nextTick(job)`       |
| `sync`      | `boolean`                             |     `false` | Makes the internal effect run immediately on creation                       | Implemented via `{ priority, sync }` passed to `effect()`             |
| `deep`      | `boolean`                             |    computed | Enables deep traversal of returned value                                    | Default is `true` only for non-array, non-ref, non-function objects   |
| `equals`    | `(a,b)=>boolean`                      | `Object.is` | Equality function for non-deep comparisons                                  | Used for array element compares and non-array comparisons             |
| `immediate` | `boolean`                             |     `false` | If true, runs callback once on initialization                               | Calls `runCb(v, INIT)` on first evaluation                            |
| `once`      | `boolean`                             |     `false` | If true, stops after first successful callback run                          | `if (opts.once === true) stop();`                                     |
| `onError`   | `(err)=>void`                         | `undefined` | Error handler for watcher callback                                          | Used in `handleError(..., { phase: "watch", onError: opts.onError })` |

## **14.5.5 Change Detection Rules**

✅ Confirmed behavior:

* For **multi-source arrays**, it compares element-by-element using `equals` and also compares lengths. 
* For **non-array sources**, it considers changed when:

  * `deep` is true (always treat as changed when the effect reruns), or
  * `equals(v, oldValue)` is false ✅ Confirmed. 

When a change is detected, it updates `oldValue` and invokes the callback. ✅ Confirmed. 

## **14.5.6 Callback Scheduling & Cancellation**

When a change is detected:

* The callback work is wrapped in a `job()` function with a **token**. If a newer change happens before the job executes, the older job becomes a no-op. ✅ Confirmed (`jobToken`, token check). 

* If `flush === "post"`: `nextTick(job)` is used ✅ Confirmed. 
  Otherwise the job runs immediately in the watcher’s current turn (but still inside the reactive engine’s scheduling model). ✅ Confirmed (`else job()`). 

---

## **14.5.7 Examples**

### Example A — Watch a signal (old/new values)

```js
import { signal, watch } from "./reactivity.js";

const count = signal(0);

const stop = watch(count, (next, prev) => {
  console.log("count changed:", prev, "→", next);
});

count.set(1);
count.set(2);

// later:
stop();
```

Why it works: signals are ref-like and are read via `unref()` inside `getValue()`. ✅ Confirmed. 

---

### Example B — Watch a derived getter (fine-grained tracking)

```js
import { signal, watch } from "./reactivity.js";

const a = signal(1);
const b = signal(2);

// Watch a computed expression without creating a computed()
const stop = watch(
  () => a() + b(),
  (sum, prevSum) => {
    console.log("sum:", prevSum, "→", sum);
  }
);

a.set(10);
b.set(20);
stop();
```

---

### Example C — Multi-source watch (Array source = “watch these sources”)

```js
import { signal, watch } from "./reactivity.js";

const first = signal("Ada");
const last = signal("Lovelace");

watch([first, last], ([f, l], [pf, pl]) => {
  console.log("name:", pf, pl, "→", f, l);
});
```

This uses the array branch of `getValue()` and array element comparison. ✅ Confirmed. 

---

### Example D — Invalidation cleanup (cancel stale async work)

```js
import { signal, watch } from "./reactivity.js";

const query = signal("");

watch(query, async (q, _prev, onInvalidate) => {
  const ctrl = new AbortController();
  onInvalidate(() => ctrl.abort());

  const res = await fetch(`/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
  const data = await res.json();

  console.log("results:", data);
}, { flush: "post" });
```

* `onInvalidate()` is guaranteed to run the previous cleanup before running the next callback. ✅ Confirmed. 
* `flush: "post"` defers callback execution with `nextTick()`. ✅ Confirmed. 

---

# **14.6 Convenience Wrappers**

## **14.6.1 `watchPostEffect(fn, opts?)`**

```js
watchPostEffect(fn, opts?) → stop()
```

Defined as:

* `watchEffect(fn, { ...opts, flush: "post" })` ✅ Confirmed. 

## **14.6.2 `watchSyncEffect(fn, opts?)`**

```js
watchSyncEffect(fn, opts?) → stop()
```

Defined as:

* `watchEffect(fn, { ...opts, flush: "sync" })` ✅ Confirmed. 

---

# **14.7 Deep Watching Internals: `_traverse()`**

When `deep` is enabled, the watcher performs a traversal:

* Avoids cycles using a `Set` of seen nodes ✅ Confirmed. 
* Traverses:

  * Arrays by iterating elements ✅ Confirmed. 
  * `Map` by traversing keys and values ✅ Confirmed. 
  * `Set` by traversing values ✅ Confirmed. 
  * Plain objects by iterating `Object.keys()` and traversing each property ✅ Confirmed. 

**What deep watch “really” means here:**

* `_traverse()` does not magically detect changes.
* It **forces reads** of nested properties so the internal effect subscribes to those reactive dependencies.

> Warning
> If the value you’re traversing is **not reactive** (not a proxy, not a ref/signal/computed), traversal won’t create meaningful subscriptions. The watcher may run once and then never again. This follows directly from the fact that tracking comes from reactive reads, not from traversal itself. (Tracking behavior is inherent to this engine’s design.)

---

# **14.8 Recipes (Real‑World Patterns)**

## **Recipe 1 — “Post” watcher to avoid intermediate states**

**Scenario:** You update multiple signals in a burst and only want the final settled value.

```js
import { signal, watch, batch } from "./reactivity.js";

const a = signal(0);
const b = signal(0);

watch(
  () => a() + b(),
  (sum) => console.log("settled sum:", sum),
  { flush: "post" }
);

batch(() => {
  a.set(5);
  b.set(7);
});
```

Why it works: `flush: "post"` defers callback work to `nextTick(job)`. ✅ Confirmed. 

---

## **Recipe 2 — Multi-source “form watcher”**

**Scenario:** React to changes across several inputs.

```js
import { signal, watch } from "./reactivity.js";

const first = signal("");
const last = signal("");
const email = signal("");

watch([first, last, email], ([f, l, e]) => {
  console.log("form snapshot:", { f, l, e });
});
```

Based on the array-source code path. ✅ Confirmed. 

---

## **Recipe 3 — Deep watch a reactive object safely**

**Scenario:** Persist settings whenever any nested value changes.

```js
import { reactive, watch } from "./reactivity.js";

const settings = reactive({
  theme: { mode: "dark" },
  sidebar: { collapsed: false },
});

watch(
  () => settings,            // getter source (recommended)
  (next) => {
    localStorage.setItem("settings", JSON.stringify(next));
  },
  { deep: true }
);
```

This relies on deep traversal `_traverse()` to read nested properties. ✅ Confirmed traversal behavior. 

---

## **Recipe 4 — Debounced watcher with invalidation**

**Scenario:** Debounce expensive work but ensure the last change wins.

```js
import { signal, watch } from "./reactivity.js";

const text = signal("");

watch(text, (t, _prev, onInvalidate) => {
  const id = setTimeout(() => {
    console.log("debounced:", t);
  }, 250);

  onInvalidate(() => clearTimeout(id));
});
```

Cleanup-before-next-run is guaranteed. ✅ Confirmed. 

---

## **Recipe 5 — One-shot watcher**

**Scenario:** Run a watcher once when a condition becomes true.

```js
import { signal, watch } from "./reactivity.js";

const ready = signal(false);

watch(
  ready,
  (isReady) => {
    if (isReady) console.log("Ready exactly once.");
  },
  { once: true }
);
```

`once` stops the watcher after the callback runs. ✅ Confirmed. 

---

## **Recipe 6 — “Immediate” initialization that still gives old/new semantics**

**Scenario:** You want the callback to run on startup with `oldValue = undefined`.

```js
import { signal, watch } from "./reactivity.js";

const token = signal("");

// oldValue will be undefined on the immediate call
watch(token, (next, prev) => {
  console.log({ prev, next });
}, { immediate: true });
```

✅ Confirmed (`prevVal === INIT ? undefined : prevVal` and immediate uses INIT). 

---

## **Recipe 7 — Scoped watchers (auto-dispose via effect scopes)**

**Scenario:** You create watchers during a component/page lifetime and want automatic teardown.

Because `watch()` is built on `effect()`, it inherits effect-scope auto-registration when used inside a scope. ✅ Confirmed (effects record disposers into `CURRENT_SCOPE`). 

```js
import { effectScope, watch, signal } from "./reactivity.js";

const scope = effectScope();

const count = signal(0);

scope.run(() => {
  watch(count, (v) => console.log("scoped count:", v));
});

count.set(1);

// teardown:
scope.stop(); // watcher is disposed automatically
```

---

## **Recipe 8 — Build React-like dependency-array effects on top of `watch()`**

This module itself uses `watch()` to implement dependency-array `useEffect` semantics (in the “React-like hooks” section). ✅ Confirmed. 

You can do the same pattern directly:

```js
import { signal, watch, untrack } from "./reactivity.js";

const a = signal(1);
const b = signal(2);

watch(
  () => [a(), b()],
  ([na, nb], _prev, onInvalidate) => {
    const ret = untrack(() => {
      console.log("deps changed:", na, nb);
      return () => console.log("cleanup");
    });
    if (typeof ret === "function") onInvalidate(ret);
  },
  { immediate: true, flush: "post" }
);
```

---

# **14.9 Edge Cases & Gotchas**

## **Gotcha 1 — Passing an Array “value” vs an Array “source list”**

```js
watch(myArray, cb) // ❌ this means “multi-source watch”
```

In this implementation, `Array.isArray(source)` always selects “multi-source mode”. ✅ Confirmed. 

**Fix:** wrap it in a getter:

```js
watch(() => myArray, cb, { deep: true })
```

---

## **Gotcha 2 — Deep watch default surprises**

`deep` defaults to `true` only when the source is:

* an object,
* not an array,
* not a ref,
* not a function ✅ Confirmed. 

That means:

* `watch(reactiveObject, cb)` tends to be deep by default
* `watch(signalValue, cb)` is **not** deep by default
* `watch([a, b], cb)` is **not** deep by default (multi-source mode)

---

## **Gotcha 3 — Deep watch old/new can be the same reference**

When `deep === true`, the watcher uses:

```js
changed = deep || !equals(v, oldValue)
```

So any rerun caused by deep dependencies triggers the callback—even if the “root object” is the same reference. ✅ Confirmed. 

That means `prev` and `next` may point to the same object instance. This is normal for deep watchers.

---

## **Gotcha 4 — Use `onInvalidate`, not `onCleanup`, inside `watch()` callbacks**

`watch()` provides `onInvalidate(fn)` and guarantees it runs before the next callback execution. ✅ Confirmed. 

That’s the intended cleanup mechanism for `watch()`.

---

# **14.10 Performance Notes**

* **Deep watchers are O(N)** over the traversed object graph per run (arrays, maps, sets, and object keys are recursively walked). ✅ Confirmed traversal behavior. 
* `_traverse()` uses a `seen` Set, so cyclic structures won’t blow the stack immediately due to infinite recursion, but very large graphs can still be expensive. ✅ Confirmed cycle guard. 
* Prefer “narrow” sources:

  * Watch a specific property: `watch(() => state.user.id, ...)`
  * Watch `length` instead of deep list: `watch(() => items.length, ...)`

> Tip
> Use `flush: "post"` when you want fewer callback invocations during bursts (because it defers callback execution and cancels stale jobs). ✅ Confirmed job token cancellation + post scheduling. 

---

# **14.11 Summary**

In `reactivity.js`, watchers are implemented as a **thin, production-ready layer** on top of `effect()`:

* `watchEffect()` is auto-tracked, cleanup-aware, and flush maps to scheduling priority. ✅ Confirmed. 
* `watch()` is explicit-source, provides `new/old` values, runs callbacks untracked, supports invalidation cleanup, and has true “post” semantics via `nextTick()`. ✅ Confirmed. 
* Deep watching is implemented via `_traverse()` and is powerful—but should be used deliberately for performance. ✅ Confirmed. 

---

Reply: **“Begin Chapter 15”** to continue.

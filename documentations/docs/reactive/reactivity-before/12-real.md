# **RawNode Reactive — reactivity.js Documentation**

## **CHAPTER 12 — FAQ**

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter answers the “why does it behave like that?” questions that come up most often when building with **RawNode Reactive**’s fine‑grained engine.

---

# **12.1 Are signals / refs / computeds supposed to be functions or objects?**

They are **callable functions** (getters) with **ref-like properties** attached for ergonomics.

* A **signal** is a function you call to read: `count()`

  * It also has `.set(next)` to write and `.value` as a getter/setter alias.
  * It is also marked like a Vue ref (`__v_isRef`) for compatibility.

<!-- :contentReference[oaicite:0]{index=0} -->

* A **computed** is also a function you call to read: `total()`

  * It also has `.value` and is marked as a ref (`__v_isRef`) and as a computed (`_isComputed`).
  * If you supply a setter, it becomes a writable computed and provides `.set(...)`.

<!-- :contentReference[oaicite:1]{index=1} -->

* A **ref** is effectively a “signal with Vue-like wrapping semantics” and uses the same callable shape with `.value` and the ref markers.

<!-- :contentReference[oaicite:2]{index=2} -->

**Why this matters:** you can write very compact reactive code using function calls (fine‑grained style), while still interoperating with ecosystems that expect a `.value` ref shape.

<!-- :contentReference[oaicite:3]{index=3} -->

---

# **12.2 How do I stop / dispose reactive work (effects, watchers, computeds)?**

RawNode Reactive provides **explicit disposal** across the board:

## **Effects**

`effect(fn)` returns a **dispose()** function.

* Disposing performs cleanup and unsubscribes the effect from all dependencies.
* Disposal also emits the plugin hook `onEffectDispose`.

<!-- :contentReference[oaicite:4]{index=4} -->

## **Watchers**

`watch(...)` and `watchEffect(...)` both ultimately run through the effect system and return a **stop()** function (the same dispose contract).

<!-- :contentReference[oaicite:5]{index=5} -->

## **Computeds**

A computed getter has a `.stop()` method attached for manual disposal.

* It also registers into the current scope automatically when one is active.

<!-- :contentReference[oaicite:6]{index=6} -->

## **Effect scopes**

Use `effectScope()` to group disposables and stop them together:

* `scope.run(fn)` executes `fn` with that scope set as the current scope.
* `scope.stop()` stops disposables in **reverse order**, then runs scope-level cleanups.
* `onScopeDispose(fn)` registers scope-level cleanup callbacks.

<!-- :contentReference[oaicite:7]{index=7} -->

---

# **12.3 When do cleanups run (effect return function vs onCleanup vs onScopeDispose)?**

There are **three distinct cleanup layers**:

## **A) Effect cleanup (returning a function)**

If your effect callback returns a function, it becomes the effect’s cleanup:

* Cleanup runs **before the effect re-runs**, and also on dispose.

<!-- :contentReference[oaicite:8]{index=8} -->

```js
import { effect } from "./reactivity.js";

const stop = effect(() => {
  const id = setInterval(() => {}, 1000);
  return () => clearInterval(id);
});

// later:
stop();
```

## **B) `onCleanup(fn)`**

`onCleanup` attaches cleanup to the **currently running consumer** (typically an effect/watchEffect/watch callback).

* It chains cleanups if multiple are registered.

<!-- :contentReference[oaicite:9]{index=9} -->

```js
import { watchEffect, onCleanup } from "./reactivity.js";

const stop = watchEffect(() => {
  const id = setInterval(() => {}, 1000);
  onCleanup(() => clearInterval(id));
});
```

## **C) Scope cleanup (`onScopeDispose`)**

This is not tied to re-running; it runs when the scope stops.

* Use this for “lifetime of the component / task / transaction” cleanup.

<!-- :contentReference[oaicite:10]{index=10} -->

---

# **12.4 What’s the difference between `effect()`, `watchEffect()`, and `watch()`?**

## **`effect(fn)`**

* Lowest-level primitive: run `fn`, track signal reads, re-run when dependencies change.
* Supports cleanup by returning a function.
* Scheduling depends on priority/sync options and the scheduler.

<!-- :contentReference[oaicite:11]{index=11} -->

## **`watchEffect(fn, opts)`**

* Convenience wrapper around `effect`:

  * Passes an `onCleanup` registrar into your callback.
  * Also accepts `flush` modes to influence scheduling priority.

<!-- :contentReference[oaicite:12]{index=12} -->

## **`watch(source, cb, opts)`**

* More explicit:

  * You provide `source` (function, signal/ref, or array of sources).
  * You get `(newValue, oldValue, onCleanup)` in the callback.
  * Supports `deep`, `immediate`, `once`, `equals`, and `flush`.

<!-- :contentReference[oaicite:13]{index=13} -->

**Rule of thumb**

* Use `effect` for “always derive and commit something.”
* Use `watchEffect` when you want cleanup ergonomics.
* Use `watch` when you need **old/new values**, **deep traversal**, or **explicit dependency shape**.

<!-- :contentReference[oaicite:14]{index=14}:contentReference[oaicite:15]{index=15} -->

---

# **12.5 What does `flush: "pre" | "post" | "sync"` mean in watchers?**

This implementation maps flush modes to **priority and timing**:

* `"pre"` → **high priority**
* `"post"` → **low priority**, and the watcher callback is deferred via `nextTick(job)`
* `"sync"` → runs synchronously (no scheduler deferral)

<!-- :contentReference[oaicite:16]{index=16}:contentReference[oaicite:17]{index=17} -->

So “post” here means: “run after the scheduler has had a chance to flush existing work,” not “after paint” in a DOM sense (there’s no DOM coupling in this file).

<!-- :contentReference[oaicite:18]{index=18}:contentReference[oaicite:19]{index=19} -->

---

# **12.6 What does `batch(fn)` guarantee (and what it doesn’t)?**

`batch(fn)` guarantees that reactive updates performed inside `fn` will:

1. Mark dependents as needing to schedule,
2. Defer scheduling until the batch exits,
3. Then schedule all queued nodes and kick `flushLoop()` in a microtask.

<!-- :contentReference[oaicite:20]{index=20} -->

Important implications:

* **It does not guarantee “only one effect run total.”**
  It guarantees that scheduling is deferred and consolidated at the end of the batch; multiple effects may still run once the scheduler flushes, depending on your dependency graph.
* `batch` is nestable (`BATCH++ / BATCH--`), and only flushes when the outermost batch exits.

<!-- :contentReference[oaicite:21]{index=21} -->

---

# **12.7 When should I use `untrack(fn)` or `peek(sig)`?**

Use these when you want to **read reactive state without creating a dependency**.

* `untrack(fn)` runs an arbitrary function with tracking disabled.

<!-- :contentReference[oaicite:22]{index=22} -->

* `peek(sig)` calls a signal/computed getter with tracking disabled (a “non-reactive read”).

<!-- :contentReference[oaicite:23]{index=23} -->

Common use cases:

* Debug logging that shouldn’t retrigger effects.
* Reading a value for conditional logic without subscribing.
* Avoiding accidental dependency capture inside helpers/utilities.

<!-- :contentReference[oaicite:24]{index=24} -->

---

# **12.8 Why does `Set.has()` / `Set.delete()` sometimes “fail” with refs/signals?**

Because **Sets are identity-based**.

A common pitfall looks like this:

* Your `Set` contains a **ref/signal function** object.
* You call `set.has(unref(theRef))`, passing the **unwrapped value**, not the stored identity.
* `Set.has()` returns `false`, since the value is not the same object identity.

In dev mode, RawNode Reactive will detect and warn about this identity mismatch **once per Set** to help you catch it early.

<!-- :contentReference[oaicite:25]{index=25} -->

Fix options:

* Store the ref itself, and query with the ref itself: `set.has(theRef)`
* Or store the unwrapped value consistently, and query with `unref(theRef)`

<!-- :contentReference[oaicite:26]{index=26} -->

---

# **12.9 Why don’t reactive `Map` / `Set` proxies unwrap refs by default? How do I opt in?**

This engine preserves **Vue-like collection semantics**: collections do not automatically unwrap ref values the way reactive plain objects can.

If you want “collection ref unwrapping,” you opt in with wrappers:

* `proxyMapRefs(map, opts)` / `proxySetRefs(set, opts)`
* `proxyCollectionRefs(target, opts)` (auto-detects Map vs Set)
* `reactiveMapRefs(iterable, opts)` / `reactiveSetRefs(iterable, opts)` (construct + wrap)

<!--  -->

### **Map write-through behavior (important)**

`proxyMapRefs` supports *write-through* assignment: if a key currently maps to a ref, calling `.set(key, plainValue)` can write into `existingRef.value` instead of replacing the ref (controlled via options).

<!--  -->

### **Set note**

Unwrapping does not eliminate identity rules. Even with wrappers, Sets still behave like Sets: identity is identity.
(That’s why the dev warning exists; see §12.8.)

<!-- :contentReference[oaicite:29]{index=29} -->

---

# **12.10 Is this file safe to load in Node/SSR? What globals does it assume?**

✅ **Yes, it is designed to be “zero-build friendly” and to avoid hard browser dependencies on load.**

* It resolves a global via `globalThis` → `window` → `global` → `{}`.
* It uses `requestAnimationFrame` if available; otherwise it falls back to `setTimeout`.
* `requestIdleCallback` is optional and guarded.
* `performance.now()` is optional and guarded; it falls back to `Date.now()`.

<!-- :contentReference[oaicite:30]{index=30} -->

Also, the dev-mode detection uses `try { ... } catch {}` around checks for `process.env.NODE_ENV` and `location.hostname`, so those won’t throw if missing (like in many SSR runtimes).

<!-- :contentReference[oaicite:31]{index=31} -->

Practical constraints:

* `reactive()` uses `Proxy` semantics. If you run in an environment without `Proxy`, deep reactive proxies won’t work (signals/effects can still be used).

<!-- :contentReference[oaicite:32]{index=32} -->

---

# **12.11 How do I debug or profile reactive behavior? (Plugins + inspection)**

## **A) Install a plugin**

There’s a small plugin bus with `install(plugin)`.

* A plugin can be either:

  * a plain object with hook functions, or
  * a factory function `(api) => pluginHooksObject`
* Hook errors are swallowed so plugins cannot crash runtime; plugin `onError` can observe plugin-hook failures.

<!-- :contentReference[oaicite:33]{index=33}:contentReference[oaicite:34]{index=34} -->

The available hook names are:

* `onSignalCreate`
* `onSignalSet`
* `onEffectSchedule`
* `onEffectRun`
* `onEffectDispose`
* `onComputeStart`
* `onComputeEnd`
* `onError`
* `onIdle`

<!-- :contentReference[oaicite:35]{index=35} -->

Example:

```js
import { install } from "./reactivity.js";

const uninstall = install(() => ({
  onSignalSet({ node, next, forced }) {
    // lightweight logging / metrics
    // node.kind === "signal"
  },
  onEffectRun({ node }) {},
  onIdle() {},
  onError(err) {}
}));

// later:
uninstall();
```

## **B) Best-effort inspection helpers**

* `inspect(nodeLike)` returns a lightweight info object (heuristic).
* `graphSnapshot()` returns a structural note (the graph tracking uses weak containers).

<!-- :contentReference[oaicite:36]{index=36} -->

**Note:** the deep inspection path is intentionally “plugins-first” to avoid holding strong references and causing memory retention in production graphs.

<!-- :contentReference[oaicite:37]{index=37} -->

---

# **12.12 Can I snapshot and restore signals (for hydration, replay, or debugging)?**

Yes—**if you name your signals**.

* When you create a signal with `opts.name`, the getter is registered in a global registry map.

<!-- :contentReference[oaicite:38]{index=38} -->

* `getActiveSignalsSnapshot()` returns `{ [name]: currentValue }` for the registered signals.
* `restoreSignals(snapshot)` sets values back (only for registered signals that still exist).

<!-- :contentReference[oaicite:39]{index=39} -->

Example:

```js
import { signal, getActiveSignalsSnapshot, restoreSignals } from "./reactivity.js";

const count = signal(0, { name: "count" });

const snap = getActiveSignalsSnapshot(); // { count: 0 }
count.set(5);

restoreSignals(snap);
console.log(count()); // 0
```

Limitations (by design):

* Only **named** signals participate. Anonymous signals won’t appear in the snapshot.

<!-- :contentReference[oaicite:40]{index=40}:contentReference[oaicite:41]{index=41} -->

---

# **12.13 Do reactive proxies unwrap refs? What about assignment “write-through”?**

✅ **Yes (with deliberate exceptions).**

For **reactive plain objects**, the Proxy handler implements:

## **Auto-unwrapping on read**

When you `get` a property:

* If the property value is a ref/signal, it returns the **unwrapped `.value`**.
* **Exception:** array numeric indices are not unwrapped (to preserve array/ref semantics).

<!--  -->

## **Write-through assignment**

When you `set` a property:

* If the existing property is a ref and you assign a non-ref value, it writes into the existing ref (`oldRef.value = newValue`) instead of replacing the ref.
* **Exception:** array numeric indices are excluded from this write-through behavior.

<!--  -->

This gives the familiar Vue behavior:

```js
import { reactive, ref } from "./reactivity.js";

const state = reactive({ n: ref(1) });

console.log(state.n); // 1 (unwrapped)
state.n = 2;          // write-through into the ref
```

If you want ref-unwrapping behavior without deep `reactive(...)`, use `proxyRefs(obj)` (a shallow proxy focused specifically on ref unwrapping and write-through).

<!--  -->

---

# **12.14 How does error handling work (and why don’t errors crash everything)?**

There is a shared error funnel `handleError(err, info)` used by several subsystems:

1. It tries to notify plugins via the `onError` hook.
2. If an `info.onError` callback is provided (e.g., via effect/watch options), it calls that.
3. As a last resort, it logs to `console.error`.

<!-- :contentReference[oaicite:45]{index=45} -->

⚠️ **Important nuance (confirmed by code):** the plugin bus `_call(hook, payload)` only forwards a single payload argument, but `handleError` calls `_call("onError", err, info || {})`. The extra `info` argument is not forwarded by `_call` (it’s ignored by the function signature).

<!-- :contentReference[oaicite:46]{index=46}:contentReference[oaicite:47]{index=47} -->

---

## **Source**

resources/assets/js/reactive/libs/reactivity.js 

---

Reply: **“Begin Chapter 13”** to continue.

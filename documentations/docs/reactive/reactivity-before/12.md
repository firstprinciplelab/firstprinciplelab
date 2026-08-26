# **RawNode Reactive — `resources/assets/js/reactive/libs/reactivity.js` Documentation**

## **CHAPTER 12 — FAQ**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **12.1 Purpose of This FAQ**

This chapter answers the “why is it doing *that*?” questions that come up when you start wiring real UI, real state, and real scheduling constraints into RawNode Reactive’s fine‑grained engine.

It is intentionally practical: every answer maps to behavior that is explicitly implemented in `reactivity.js` (signals, effects, computeds, proxy reactivity, watchers, scheduling, scopes, and the Vue/React-like compatibility helpers).

---

# **12.2 Signals, Refs, and Computeds**

#### **Q: Are signals “functions” or “objects”? How do I read/write them?**

Signals are **callable functions**.

* **Read** by calling: `count()`
* **Write** with: `count.set(next)` (where `next` can be a value or `(prev) => next`)
* Signals also track dependencies when read inside an active consumer (effect/computed/watch).

```js
import { signal, effect } from "./reactivity.js";

const count = signal(0);

effect(() => {
  console.log("count =", count());
});

count.set(1);
count.set((n) => n + 1);
```

> Note: When you read a signal while an effect/computed is running, it links the current consumer to the signal’s subscriber set for future updates.

---

#### **Q: Do signals have `.value` like Vue refs?**

Yes. The signal getter is “ref-decorated”:

* It gets `__v_isRef` and `__rn_isRef`
* It gets a `.value` getter/setter that proxies to `signal()` / `signal.set(...)`

That means both styles work:

```js
import { signal } from "./reactivity.js";

const count = signal(1);

console.log(count());       // 1
console.log(count.value);   // 1

count.set(2);
count.value = 3;

console.log(count());       // 3
```

---

#### **Q: What’s the difference between `signal()` and `ref()`?**

They are **very similar in shape** (both are callable + `.value`), but `ref()` adds Vue-like semantics:

* Default equality for `ref()` is `Object.is` (identity-style), not the `signal()` default `===` behavior (unless you pass `opts.equals`).
* If you create `ref(value)` with an object, it wraps it as `reactive(value)` immediately.
* If you later assign an object to a ref, `ref`’s overridden setter wraps it into `reactive(...)` before storing.

```js
import { ref, isReactive } from "./reactivity.js";

const r = ref({ a: 1 });
console.log(isReactive(r())); // true (the object is reactive)
```

---

#### **Q: When should I use `computed()` vs `memo()`?**

* `computed(getter)` returns a **callable ref-like getter** with caching, dependency tracking, and invalidation fanout.
* `memo(fn)` is a tiny wrapper over `computed(fn)` that returns a plain function reading the computed value.

```js
import { computed, memo, signal } from "./reactivity.js";

const a = signal(2);
const b = signal(3);

const sum1 = computed(() => a() + b());
const sum2 = memo(() => a() + b());

console.log(sum1()); // 5
console.log(sum2()); // 5
```

---

# **12.3 Effects, Scheduling, and nextTick**

#### **Q: Do effects run immediately or later?**

By default, effects are **scheduled** (not run immediately). The effect node is created, marked scheduled, and put into the scheduler via `scheduleTask(...)`.

If you pass `{ sync: true }`, the effect runs immediately (synchronously).

```js
import { effect, signal } from "./reactivity.js";

const s = signal(0);

// async/scheduled by default
effect(() => console.log("scheduled:", s()));

// sync/inline
effect(() => console.log("sync:", s()), null, { sync: true });

s.set(1);
```

---

#### **Q: How does cleanup work in `effect()`?**

If your effect function returns a function, RawNode Reactive stores it as the cleanup and runs it before the next run (and on dispose).

```js
import { effect, signal } from "./reactivity.js";

const on = signal(true);

const stop = effect(() => {
  if (!on()) return;

  const id = setInterval(() => console.log("tick"), 1000);
  return () => clearInterval(id); // cleanup
});

on.set(false); // next run cleans up interval
stop();        // dispose also cleans up + unsubscribes
```

---

#### **Q: What is `startTransition()` actually doing here?**

`startTransition(fn)` increments an internal `TRANSITIONS` depth counter while `fn()` runs.

That matters because effects created while `TRANSITIONS > 0` default to **low priority scheduling** (`"low"`), unless you override `opts.priority`.

So it’s a “make newly-created reactive work lower priority” tool.

```js
import { startTransition, effect } from "./reactivity.js";

startTransition(() => {
  effect(() => {
    // This effect defaults to priority "low" because TRANSITIONS > 0 here.
  });
});
```

---

#### **Q: What is `batch()` and what does it guarantee?**

`batch(fn)` delays scheduling until the batch depth returns to zero, then schedules all touched dependents and triggers a flush loop.

Signals also have an explicit “BATCH mode” path:

* If `BATCH > 0`, signal updates mark dependents into `_BATCH_QUEUE` rather than scheduling immediately.

```js
import { signal, effect, batch } from "./reactivity.js";

const a = signal(1);
const b = signal(2);

effect(() => {
  console.log("sum:", a() + b());
});

batch(() => {
  a.set(10);
  b.set(20);
});
// effect runs once after batch exits (scheduled in a microtask)
```

> Tip: `batch()` is the go-to tool when you’re applying multiple coordinated state changes and want to avoid intermediate recalcs.

---

#### **Q: What does `nextTick()` mean in this engine?**

`nextTick(fn?)` returns a Promise that resolves:

* **Immediately on the next microtask** if the scheduler is idle (no queued work and not flushing).
* Otherwise, it queues a task into `_nextTickQ`, forces the flush loop to progress, and resolves after the scheduler reaches idle.

When the scheduler becomes empty, it calls `onIdle` plugins and drains queued nextTick callbacks.

```js
import { signal, effect, nextTick } from "./reactivity.js";

const s = signal(0);
effect(() => console.log("effect saw:", s()));

s.set(1);

// Wait until the scheduler goes idle.
await nextTick();
console.log("idle now");
```

---

# **12.4 Reactive Proxies, Ref Unwrapping, and Collections**

#### **Q: Why does `reactive()` unwrap refs in objects but not arrays?**

This module implements Vue-like parity rules:

* In the Proxy `get` trap, if the property value is a ref/signal/computed, it is unwrapped **unless**:

  * The target is an array **and** the key is a numeric index (integer key).

```js
import { reactive, ref } from "./reactivity.js";

const r = ref("hi");
const state = reactive({ msg: r, list: [r] });

console.log(state.msg);     // "hi"  (unwrapped)
console.log(state.list[0]); // ref function (NOT unwrapped at numeric index)
```

---

#### **Q: Why does assigning to a ref property in a reactive object “write through” instead of replacing it?**

Also Vue-parity:

If you have a reactive object and a property currently holds a ref, then:

* `state.foo = 123` writes to `fooRef.value = 123` (or `fooRef.set(123)`), instead of replacing the ref object.
* Again, arrays at numeric indices are excluded from this behavior.

```js
import { reactive, ref } from "./reactivity.js";

const foo = ref(1);
const state = reactive({ foo });

state.foo = 42;        // write-through: updates foo.value
console.log(foo());    // 42
console.log(state.foo);// 42
```

---

#### **Q: Why does `Set.has(1)` fail even though I “put a ref(1) in the Set”?**

Because Sets are identity-based collections.

This module includes a **dev-only warning** for the classic pitfall:

* You store a ref in a Set (`set.add(ref(1))`)
* Then you query using the unwrapped value (`set.has(1)`) and get `false`
* In dev mode, it warns once per Set instance about identity mismatch.

```js
import { reactive, ref, unref } from "./reactivity.js";

const r = ref(1);
const s = reactive(new Set());

s.add(r);

console.log(s.has(1));        // false (identity mismatch)
console.log(s.has(r));        // true
console.log(s.has(unref(r))); // false (still a number)
```

> Warning: This is not a bug — it’s how Sets work. Store refs consistently, or store unwrapped values consistently.

---

#### **Q: “But I want Map/Set iteration to unwrap ref values.” Can I opt in?**

Yes — explicitly. This engine preserves Vue’s default behavior (“refs inside collections are NOT auto-unwrapped”) in the core reactive collection proxies.

But it provides opt-in wrappers:

* `proxyMapRefs(map, opts?)`: unwraps **values** on `.get()`, iteration, and `.forEach()`. Supports optional write-through on `.set()` when the existing value is a ref (default `true`).
* `proxySetRefs(set, opts?)`: unwraps on iteration and `.forEach()`, but it **does not** change identity semantics for `.has()` / `.delete()`.

There’s also `proxyCollectionRefs(target)` and constructors `reactiveMapRefs(...)`, `reactiveSetRefs(...)`.

```js
import { reactive, ref, proxyMapRefs } from "./reactivity.js";

const m = reactive(new Map([["a", ref(1)]]));
const pm = proxyMapRefs(m);

console.log(pm.get("a")); // 1 (unwrapped)
```

---

# **12.5 Watching, Cleanup, and Scopes**

#### **Q: What’s the difference between `watchEffect()` and `effect()` here?**

`watchEffect(fn, opts?)` is implemented as an `effect(...)` wrapper that:

* Maps `flush` to a scheduler priority:

  * `"pre"` → high
  * `"post"` → low
  * otherwise → normal
* Provides Vue-like `onCleanup` to the callback: `fn((cb) => onCleanup(cb))`

So it’s “effect + ergonomic cleanup + flush semantics.”

```js
import { watchEffect, signal } from "./reactivity.js";

const n = signal(0);

watchEffect((onCleanup) => {
  const id = setInterval(() => console.log("n:", n()), 250);
  onCleanup(() => clearInterval(id));
});

n.set(1);
```

---

#### **Q: How do I do a deep watch?**

Use `watch(source, cb, { deep: true })`.

Also note the default `deep` behavior:

* If `source` is a plain object (not array, not ref, not function), `deep` defaults to `true`.

When deep mode is on, the watcher traverses the value graph via `_traverse(v)` to touch nested properties/collection entries and register reactive reads.

```js
import { reactive, watch } from "./reactivity.js";

const state = reactive({ user: { name: "A" } });

watch(
  state,
  (nv, ov) => console.log("changed", { nv, ov }),
  { deep: true }
);

state.user.name = "B";
```

---

#### **Q: How do I cancel a watcher?**

`watch(...)` returns a `stop` function (it is the disposer returned by the underlying `effect(...)`).

```js
import { signal, watch } from "./reactivity.js";

const n = signal(0);

const stop = watch(n, (nv, ov) => {
  console.log("n changed", ov, "->", nv);
});

n.set(1);
stop();
n.set(2); // no log
```

---

#### **Q: How does cleanup work in `watch()`?**

Watcher callbacks receive `(newVal, oldVal, onInvalidate)`:

* Call `onInvalidate(fn)` to register a cleanup that will run before the next callback execution.
* If `flush: "post"`, the callback job is scheduled via `nextTick(job)`; otherwise it runs immediately.

Also:

* `opts.once === true` stops the watcher after the first callback run.

---

#### **Q: How do I group and dispose many effects/watchers together?**

Use `effectScope()`.

* `scope.run(fn)` runs `fn()` with that scope as the active scope.
* Effects created inside the scope auto-register their disposer into the scope (see effect’s scope integration).
* `scope.stop()` disposes recorded disposables (reverse order) and then runs scope-level cleanup callbacks.

You can also register cleanup with `onScopeDispose(fn)` while a scope is active.

```js
import { effectScope, effect, signal, onScopeDispose } from "./reactivity.js";

const s = signal(0);

const scope = effectScope();
scope.run(() => {
  effect(() => console.log("scoped:", s()));
  onScopeDispose(() => console.log("scope disposed"));
});

s.set(1);

scope.stop(); // disposes the effect + runs scope cleanup
s.set(2);     // no log
```

---

# **12.6 Dev Mode, Instrumentation, and Snapshots**

#### **Q: How do I enable dev-only warnings (like Set identity warnings)?**

Dev mode is computed by:

1. `globalThis.__RAWNODE_DEV__` if explicitly set
2. else `process.env.NODE_ENV !== "production"` (Node / env-polyfilled bundles)
3. else browser hostname heuristic: `localhost`, `127.0.0.1`, `[::1]`
4. otherwise `false`

So to force-enable warnings:

```js
globalThis.__RAWNODE_DEV__ = true;
```

---

#### **Q: How do I hook into the reactive engine for devtools/profiling?**

Use `install(plugin)`.

* If you pass an object plugin, it’s added directly to the internal plugin Set and you get an uninstall function back.
* If you pass a function, it’s called with a frozen API object (shape only) and may return an object containing hook functions. The returned object is installed, and you get an uninstall function.

Hooks invoked by `_call(hook, payload)` are guarded so plugin errors never break runtime.

```js
import { install } from "./reactivity.js";

const uninstall = install({
  onSignalSet({ node, next }) {
    console.log("signal set:", node.name, "=>", next);
  },
  onIdle() {
    console.log("scheduler idle");
  },
});

// later
uninstall();
```

---

#### **Q: Can I snapshot and restore signal values (for hydration/debugging)?**

Yes, but only for **named** signals.

* If you pass `opts.name` to `signal(initial, opts)`, the signal’s getter is stored in a global registry keyed by name.
* `getActiveSignalsSnapshot()` reads all registered signals into a plain object snapshot.
* `restoreSignals(snapshot)` sets registered signals to the snapshot values (if `.set` exists).

```js
import { signal, getActiveSignalsSnapshot, restoreSignals } from "./reactivity.js";

const count = signal(1, { name: "count" });

const snap = getActiveSignalsSnapshot();
count.set(999);

restoreSignals(snap);
console.log(count()); // 1
```

> Note: Only signals that were created with a string `opts.name` participate in this registry-based snapshot/restore path.

---

#### **Q: Where is `onMount()`? I saw “Lifecycle Hooks” mentioned.**

This module exposes lifecycle registration via `createLifecycle()` (not a global `onMount` export):

* `createLifecycle()` returns an object with `onMount`, `onUnmount`, `onError`, and internal runners `_runMount`, `_runUnmount`, `_runError`.

This is meant to be integrated by higher-level component/runtime layers that decide when “mount/unmount” happens.

---

# **12.7 Summary**

If you remember nothing else:

* Signals are callable and ref-like (`.set`, `.value`) and drive fine-grained updates.
* Effects are scheduled by default, sync when `{ sync: true }`, and support cleanup by returning a function.
* `batch()` collapses scheduling across multiple updates; `nextTick()` resolves when the scheduler becomes idle.
* `reactive()` implements Vue-like ref unwrapping rules, including array-index exceptions and write-through behavior.
* `effectScope()` gives you deterministic teardown for whole subtrees of effects/watchers.

---

Reply: **“Begin Chapter 13”** to continue.

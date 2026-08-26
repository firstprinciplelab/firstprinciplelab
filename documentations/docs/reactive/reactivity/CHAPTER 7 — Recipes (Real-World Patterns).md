# **RawNode Reactive — `resources/assets/js/reactive/libs/reactivity.js` Documentation**

## **CHAPTER 7 — Recipes (Real-World Patterns)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **7.1 Recipe Ground Rules (So the Examples Behave Like Your App)**

These recipes assume the **actual runtime semantics** of `reactivity.js`:

* **Effects are async by default** (scheduled through the cooperative scheduler). If you need an effect to run immediately (and subscribe immediately), pass `{ sync: true }`.
* Use **`nextTick()`** when you need an “after flush / after idle” barrier (similar to Vue’s `nextTick`). It resolves once the scheduler reaches idle and drains pending nextTick callbacks.
* Always **dispose** what you create:

  * `effect()` returns a disposer.
  * `watch()` returns a stop function.
  * `effectScope()` lets you stop *everything in a scope at once*.

> Tip
> If you want deterministic console output in examples, create effects with `{ sync: true }`, and use `await nextTick()` after mutations.

---

# **7.2 Recipe 1 — Atomic Multi-Updates With `batch()` (Prevent “Double Renders”)**

## Scenario

You need to update **multiple signals** (or reactive properties) in a single “transaction” so downstream work is scheduled once.

## Code (copy/paste)

```js
import { signal, computed, effect, batch, nextTick } from "./reactivity.js";

async function main() {
  const first = signal("Ada");
  const last = signal("Lovelace");

  const fullName = computed(() => `${first()} ${last()}`);

  const stop = effect(
    () => {
      console.log("fullName =", fullName());
    },
    null,
    { sync: true } // run immediately so dependencies are registered now
  );

  console.log("— batching updates —");
  batch(() => {
    first.set("Grace");
    last.set("Hopper");
  });

  // Wait until scheduled work flushes and the scheduler hits idle.
  await nextTick();

  stop();
}

main();
```

## What’s happening

* While batching (`BATCH > 0`), `signal.set()` **does not immediately schedule dependents**. Instead it marks them for later in the internal batch queue.
* When the batch exits (`BATCH === 0`), the runtime schedules the collected work in a microtask, then flushes the scheduler loop.

## Gotchas + best practices

* ✅ Confirmed: **Batching is nestable** (it increments/decrements a depth counter). Only the outermost batch flushes scheduling.
* Avoid doing heavy synchronous work *inside* `batch()`; `batch()` is meant to **defer scheduling**, not to time-slice your own CPU loops.

---

# **7.3 Recipe 2 — UI “Transitions” With `startTransition()` (Low-Priority Work Lane)**

## Scenario

You have “urgent” updates (typing, toggles) and “non-urgent” updates (expensive derived work). You want the expensive work to run in the **low-priority lane**.

## Code (copy/paste)

```js
import { signal, effect, startTransition, nextTick } from "./reactivity.js";

async function main() {
  const query = signal("");
  const resultsCount = signal(0);

  // High priority + sync: acts like an "urgent render"
  effect(
    () => {
      console.log("[urgent] query =", query());
    },
    null,
    { priority: "high", sync: true }
  );

  // Create a low-priority effect by creating it inside startTransition()
  startTransition(() => {
    effect(() => {
      const q = query();

      // simulate heavy compute
      let n = 0;
      for (let i = 0; i < 200_000; i++) {
        if ((i + q.length) % 17 === 0) n++;
      }

      resultsCount.set(n);
      console.log("[transition] resultsCount =", n);
    });
  });

  // Trigger updates
  query.set("r");
  query.set("ra");
  query.set("raw");

  await nextTick();
}

main();
```

## What’s happening

* `startTransition(fn)` increments an internal transition depth, runs `fn`, then decrements it and microtasks a scheduler flush.
* When you create an effect during a transition and you did **not** specify `opts.priority`, the effect defaults to `"low"` priority (`TRANSITIONS > 0 ? "low" : "normal"`).

## Gotchas + best practices

* ✅ Confirmed: `startTransition()` affects **effect creation**, not arbitrary state writes. If you want a specific effect to be low priority, either:

  * create it inside `startTransition()`, or
  * pass `{ priority: "low" }` explicitly.
* If you accidentally create urgent effects inside `startTransition()`, they’ll default to low priority too—be explicit with `priority` for critical work.

---

# **7.4 Recipe 3 — Cancelable Async With `watch()` + `onInvalidate()` (Fetch Without Races)**

## Scenario

You want to react to a changing value (search query) and run async work, but **cancel stale requests** when the value changes quickly.

## Code (copy/paste)

```js
import { signal, watch, nextTick } from "./reactivity.js";

function fakeFetch(query, { signal } = {}) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve({ query, items: [query.toUpperCase()] }), 120);

    if (signal) {
      signal.addEventListener("abort", () => {
        clearTimeout(t);
        reject(Object.assign(new Error("AbortError"), { name: "AbortError" }));
      });
    }
  });
}

async function main() {
  const query = signal("a");
  const data = signal(null);

  const stop = watch(
    query,
    async (q, prev, onInvalidate) => {
      const controller = new AbortController();
      onInvalidate(() => controller.abort());

      try {
        const res = await fakeFetch(q, { signal: controller.signal });
        data.set(res);
        console.log("loaded:", res);
      } catch (e) {
        if (e && e.name === "AbortError") return;
        throw e;
      }
    },
    { immediate: true, flush: "post" }
  );

  query.set("ra");
  query.set("raw");
  query.set("rawnode");

  await nextTick();
  stop();
}

main();
```

## What’s happening

* `watch()` gives your callback an `onInvalidate(fn)` hook. The runtime calls your previous invalidation cleanup **before** the next callback runs.
* The `watch()` callback runs inside `untrack(...)`, so reads inside the callback **do not accidentally become dependencies** (you won’t “subscribe” the watcher to random signals you read in the callback).
* With `{ flush: "post" }`, the watcher schedules work via `nextTick(job)` (after scheduler idle).

## Gotchas + best practices

* ✅ Confirmed: For array sources, `watch()` does element-level comparisons when both old/new values are arrays.
* Prefer `{ flush: "post" }` when the callback needs the “final settled state” after reactive work.
* If you need immediate synchronous reactions (rare), use `{ flush: "sync" }` or `opts.sync: true` (where supported via `watchEffect` / internal effect scheduling).

---

# **7.5 Recipe 4 — “Component Lifetime” With `effectScope()`**

## Scenario

You’re building UI/controller objects that spawn multiple effects/watchers/computeds, and you want a single `destroy()` to stop them all.

## Code (copy/paste)

```js
import { effectScope, signal, computed, watchEffect, onScopeDispose } from "./reactivity.js";

function createCounterUnit() {
  const scope = effectScope(); // not detached: will attach to a parent scope if one exists
  const count = signal(0);
  const doubled = computed(() => count() * 2);

  scope.run(() => {
    watchEffect((onCleanup) => {
      console.log("count =", count(), "doubled =", doubled());
      onCleanup(() => console.log("cleanup before re-run / stop"));
    });

    onScopeDispose(() => {
      console.log("scope disposed");
    });
  });

  return {
    count,
    doubled,
    destroy() {
      scope.stop();
    },
  };
}

const unit = createCounterUnit();
unit.count.set(1);
unit.count.set(2);
unit.destroy();
unit.count.set(3); // no logs: scope is stopped
```

## What’s happening

* `effectScope()` creates a scope that can `run(fn)` and later `stop()` all registered disposables/cleanups.
* Effects created while a scope is active are auto-registered into that scope, so calling `scope.stop()` disposes them in reverse order.
* `onScopeDispose(fn)` registers extra scope-level cleanup callbacks.

## Gotchas + best practices

* ✅ Confirmed: A non-detached scope is owned by the current scope if one exists; stopping the parent stops the child scope too.
* Use scopes for:

  * route/view teardown
  * widget instances
  * subscriptions + timers + effects that must be fully cleaned

---

# **7.6 Recipe 5 — Ref Ergonomics Inside Objects: Reactive Unwrap + Write-Through**

## Scenario

You want Vue-like behavior:

* Reading `state.foo` returns the unwrapped value of a ref/signal
* Assigning `state.foo = 123` updates `fooRef.value` instead of replacing it

## Code (copy/paste)

```js
import { reactive, ref, proxyRefs, reactiveRefs } from "./reactivity.js";

const state = reactive({
  user: {
    name: ref("Ada"),
    age: ref(36),
  },
});

console.log(state.user.name); // "Ada" (auto-unwrapped)
state.user.age = 37;          // write-through to the ref (doesn't replace it)

console.log(state.user.age);  // 37

// For plain objects (non-reactive), use proxyRefs:
const viewModel = proxyRefs({
  title: ref("Hello"),
});

console.log(viewModel.title); // "Hello"
viewModel.title = "Hi";       // write-through to ref.value

// Convenience: reactiveRefs = proxyRefs(reactive(obj))
const setupState = reactiveRefs({ label: ref("Ready") });
console.log(setupState.label); // "Ready"
```

## What’s happening

* Reactive proxies unwrap refs when reading properties on reactive **objects** (but not shallow proxies, and not array numeric indices).
* Assigning to a property that currently holds a ref performs **write-through** (updates the ref) unless you’re replacing with another ref, and unless it’s an array numeric index.
* `proxyRefs(obj)` provides a similar unwrap/write-through layer for plain objects.

## Gotchas + best practices

> Warning
> Arrays are special: refs at numeric indices are **not auto-unwrapped**, and write-through is disabled for numeric indices. This matches the runtime’s explicit integer-key checks.

* If you truly want to replace the ref object, assign a new ref explicitly: `state.user.age = ref(99)`.

---

# **7.7 Recipe 6 — Reactive `Map`/`Set` + Opt-In Ref Unwrapping for Collections**

## Scenario

You want reactive collections, but you also want “nice” ergonomics when the collection stores refs.

By default, RawNode Reactive intentionally keeps Vue-like semantics:

* **Collections do not auto-unwrap refs**
* Sets remain identity collections (a ref and its unwrapped value are not the same key)

Then it offers opt-in wrappers:

* `proxyMapRefs(map)` / `proxySetRefs(set)`
* `reactiveMapRefs()` / `reactiveSetRefs()`

## Code (copy/paste)

```js
import { reactive, ref, proxyMapRefs, reactiveMapRefs, proxySetRefs } from "./reactivity.js";

// Core reactive Map: NO ref unwrapping by default.
const raw = new Map([["a", ref(1)], ["b", ref(2)]]);
const m = reactive(raw);

console.log("core get:", m.get("a")); // -> ref (callable), not 1

// Opt-in wrapper: unwrap values on get()/iteration/forEach()
const m2 = proxyMapRefs(m);
console.log("proxyMapRefs get:", m2.get("a")); // -> 1

// writeThrough default: true (updates existing ref instead of replacing)
m2.set("a", 10);
console.log("raw ref value:", raw.get("a").value); // 10

// Convenience constructor: reactive + proxyMapRefs
const m3 = reactiveMapRefs([["x", ref(5)]]);
console.log(m3.get("x")); // 5

// Sets: proxySetRefs unwraps iteration/forEach only (identity rules still apply)
const s = reactive(new Set([ref(1)]));
const s2 = proxySetRefs(s);

for (const v of s2) console.log("iter:", v); // 1
console.log("has(1)?", s.has(1));            // false (identity)
```

## What’s happening

* The collection layer instruments Map/Set operations and tracks dependencies safely while preserving brand checks (methods operate on the raw via `toRaw(this)` patterns).
* `proxyMapRefs()` wraps `.get()`, iteration, and `.forEach()` to unwrap ref values and supports optional write-through on `.set()` (default `writeThrough: true`).
* `proxySetRefs()` unwraps values during iteration/forEach, but does **not** (and should not) change identity semantics for `.has()` / `.delete()`.

## Gotchas + best practices

> Note
> In dev mode, the runtime warns once per Set if you hit the common “ref identity mismatch” pitfall (e.g. storing refs but querying with unwrapped values).

* Prefer `Map` when you need key/value lookups and ref/value ergonomics.
* Prefer `Set` when identity semantics are desired and explicit.

---

# **7.8 Recipe 7 — Build a Devtools/Telemetry Plugin With `install()`**

## Scenario

You want observability into runtime activity (signal sets, effect runs, idle points), without patching core code.

## Code (copy/paste)

```js
import { install, signal, effect, nextTick } from "./reactivity.js";

async function main() {
  const uninstall = install({
    onSignalSet({ node, next, forced }) {
      console.log("[plugin] signal set:", node.name ?? "(anonymous)", "=>", next, forced ? "(forced)" : "");
    },
    onEffectRun({ node }) {
      console.log("[plugin] effect run:", node.name ?? "(anonymous)");
    },
    onIdle({ at }) {
      console.log("[plugin] scheduler idle at:", at);
    },
    onError(err) {
      console.log("[plugin] error:", err);
    },
  });

  const count = signal(0, { name: "count" });

  effect(
    () => {
      console.log("count =", count());
    },
    null,
    { sync: true }
  );

  count.set(1);
  count.trigger?.(); // force notify (if you rely on mutation-in-place patterns)

  await nextTick();

  uninstall();
}

main();
```

## What’s happening

* `install(plugin)` accepts:

  * a **plain object** plugin (added directly), or
  * a **factory function** that returns a plugin object. It always returns an `uninstall()` function.
* Plugin hook errors are swallowed so plugins cannot break runtime execution; the runtime optionally forwards plugin hook errors to the plugin’s `onError` if present.
* Signals can be named via `signal(value, { name })`, and you can force-notify via `signal.trigger()` (useful for mutable objects).

## Gotchas + best practices

* ✅ Confirmed: Plugin hooks are best-effort; never rely on them for correctness (they are observational by design).
* Keep plugin hooks fast—these run on hot paths (`onSignalSet`, `onEffectRun`, etc.).

---

# **7.9 Recipe 8 — “After Update” Barriers With `nextTick()`**

## Scenario

You need to run logic after reactive effects finish (DOM measurement, logging final state, test assertions, etc.).

## Code (copy/paste)

```js
import { signal, effect, nextTick } from "./reactivity.js";

async function main() {
  const msg = signal("hi");

  effect(
    () => {
      console.log("[render]", msg());
    },
    null,
    { sync: true } // subscribe now
  );

  msg.set("hello");
  msg.set("hello!!!");

  // Wait until the scheduler reaches idle and drains nextTick tasks
  await nextTick();

  console.log("[after flush] safe to measure / assert / read final UI state");
}

main();
```

## What’s happening

* If there’s no pending work, `nextTick()` resolves on the next microtask (Vue-like behavior).
* If there *is* pending scheduled work, `nextTick()` queues the callback and resolves after the scheduler becomes idle (it drains `_nextTickQ` during idle notification).

## Gotchas + best practices

* Use `nextTick()` for “reactive flush boundaries,” not for long delays.
* If you want a strict immediate effect run (no scheduling), use `{ sync: true }` on the effect itself, not `nextTick()`.

---

# **7.10 Recipe 9 — Prevent Accidental Dependencies With `untrack()` and `peek()`**

## Scenario

You’re inside an effect (or computed) and want to read some value **without subscribing** to it.

## Code (copy/paste)

```js
import { signal, effect, peek, untrack } from "./reactivity.js";

const a = signal(1);
const b = signal(10);

effect(
  () => {
    console.log("a =", a());

    // b is read WITHOUT tracking => changes to b won't rerun this effect
    console.log("b snapshot =", peek(b));

    // untrack is the "general" version (wrap any reads)
    const sum = untrack(() => a() + b());
    console.log("untracked sum =", sum);
  },
  null,
  { sync: true }
);

b.set(11); // should NOT rerun the effect
a.set(2);  // reruns, prints latest b snapshot
```

## What’s happening

* `peek(sig)` temporarily disables tracking and reads a signal (or any callable getter) without registering dependencies.
* `untrack(fn)` disables tracking for any reads inside `fn` and then restores the prior tracking state.

## Gotchas + best practices

* ✅ Confirmed: `watch()` callbacks are already run inside `untrack(...)`, so you usually don’t need extra `untrack()` inside a watcher callback.
* Use `peek()` for quick reads; use `untrack()` for blocks where you want strong “no dependency” guarantees.

---

# **7.11 Chapter Summary**

You now have production-ready patterns for:

* atomic updates (`batch`)
* priority-aware workloads (`startTransition` + effect priority)
* cancelable async (`watch` + `onInvalidate`)
* scoped lifetimes (`effectScope`)
* ref ergonomics (reactive unwrap + write-through, `proxyRefs`, `reactiveRefs`)
* reactive collections + opt-in unwrapping (`proxyMapRefs`, `proxySetRefs`, `reactiveMapRefs`)
* instrumentation (`install`)
* flush boundaries (`nextTick`)
* dependency hygiene (`untrack`, `peek`)

---

Reply: “Begin Chapter 8” to continue.

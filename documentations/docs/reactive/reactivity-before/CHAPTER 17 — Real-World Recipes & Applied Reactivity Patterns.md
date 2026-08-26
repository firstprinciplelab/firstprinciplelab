# **RawNode Reactive — resources/assets/js/reactive/libs/reactivity.js Documentation**

## **CHAPTER 17 — Real-World Recipes & Applied Reactivity Patterns**

*(Production-Grade, Enterprise-Level Documentation)*

---

### **What this chapter is**

This chapter is a **recipe book** for building real application behavior using **only** the exports inside:

`resources/assets/js/reactive/libs/reactivity.js`

No router, no DOM helpers, no other RawNode modules — just the fine‑grained reactive core.

> Note
> Many APIs in this module are intentionally “Vue/Solid/React-familiar” (signals/refs, watch/watchEffect, effect scopes, transitions), but the runtime behavior is defined by this file’s code.

---

# **17.1 Recipe: Derived State (computed) + Side Effects (effect) + Cleanup**

## Scenario

You want:

* **source state** (signals)
* **derived state** (computed)
* an **effect** that reacts to it
* a **cleanup** function that runs before re-run / on dispose

## Code (copy/paste runnable)

```js
import { signal, computed, effect, nextTick } from "./reactivity.js";

const first = signal("Ada");
const last = signal("Lovelace");

// Derived state: lazily evaluated and cached until invalidated
const fullName = computed(() => `${first()} ${last()}`);

// Side effect: runs when dependencies change.
// Returning a function registers a cleanup (called before re-run / on dispose).
const dispose = effect(() => {
  console.log("fullName =", fullName());

  return () => {
    console.log("cleanup: about to re-run or dispose this effect");
  };
});

// Mutate signals (signals are callable; they also have `.set()` and `.value`)
first.value = "Grace";
last.set("Hopper");

// Wait for the scheduler to reach idle (ensures the effect flushes)
await nextTick();

// Stop the effect explicitly
dispose();
```

## Explanation

* `computed()` tracks `first()` and `last()` reads, becomes **dirty** when either changes, and only re-evaluates when read again. 
* `effect()` tracks whatever it reads during execution and schedules re-runs through the internal scheduler; a returned function becomes the cleanup handler. 
* `signal()` returns a callable getter, with `.set()` and `.value` (getter/setter), plus `.trigger()` for force-notify. 
* `nextTick()` resolves once the scheduler becomes idle (or next microtask when nothing is queued). 

## Gotchas + best practices

* **Don’t rely on “immediate” synchronous re-runs.** Effects are scheduled; use `await nextTick()` when you need “state has flushed.” 
* Prefer `computed()` for *pure* derivations; prefer `effect()` for *side effects* (logging, I/O, bridging to external systems). 

---

# **17.2 Recipe: Choosing Between signal(), ref(), and reactive() (and When to trigger())**

## Scenario

You need to represent:

* primitives
* objects you want to mutate deeply
* objects you *don’t* want proxied (manual invalidation)

This file gives you multiple correct choices.

## Code: reactive() for deep objects

```js
import { reactive, effect } from "./reactivity.js";

const state = reactive({
  user: { name: "Ada" },
  clicks: 0,
});

effect(() => {
  console.log("user.name =", state.user.name, "| clicks =", state.clicks);
});

state.clicks += 1;          // triggers
state.user.name = "Grace";  // triggers
```

## Code: ref() for “single box” values (auto-reactive for objects)

```js
import { ref, effect } from "./reactivity.js";

const user = ref({ name: "Ada" });

effect(() => {
  console.log("user.name =", user.value.name);
});

// The object inside ref() is made reactive
user.value.name = "Grace";

// Assigning a new object is also wrapped into reactive()
user.value = { name: "Linus" };
```

## Code: signal() for raw objects + manual trigger()

```js
import { signal, effect } from "./reactivity.js";

const socketState = signal({ connected: false });

effect(() => {
  console.log("connected =", socketState().connected);
});

// Mutating the same object reference does NOT pass through signal.equals()
// so you must force-notify:
socketState().connected = true;
socketState.trigger(); // force notify dependents
```

## Explanation

* `reactive()` creates a deep Proxy with property-level tracking and triggering. 
* `ref()` wraps object values using `reactive()` (both initially and on assignment via `ref.set`). 
* `signal()` is a value container with equality checks on `.set()`, and **`.trigger()`** for “I mutated something in place; please re-run dependents.” 

## Gotchas + best practices

* Prefer `ref({ ... })` when you want a **single reactive box** whose `.value` is deep-reactive automatically. 
* Prefer `signal(markRaw(obj))` only if **you want to guarantee it won’t be proxied elsewhere** (e.g., you pass it into `reactive()` later). `markRaw()` tags an object so `_createReactive()` returns it unchanged. 
* If you store **large non-plain objects** (class instances, sockets, big caches), `signal(...)+trigger()` can be cleaner than trying to proxy them.

---

# **17.3 Recipe: Atomic Multi-Step Updates with batch()**

## Scenario

You want to update multiple signals/fields and ensure:

* dependents aren’t scheduled repeatedly mid-update
* downstream effects see a coherent final state

## Code

```js
import { signal, computed, effect, batch, nextTick } from "./reactivity.js";

const a = signal(1);
const b = signal(2);
const sum = computed(() => a() + b());

effect(() => {
  console.log("sum =", sum());
});

batch(() => {
  a.set(10);
  b.set(20);

  // Reads inside batch see new values...
  console.log("inside batch sum =", sum());
});

// ...but effects are scheduled after the batch drains
await nextTick();
```

## Explanation

* `batch()` increments an internal depth counter and defers scheduling until it returns to 0, then schedules touched nodes and runs `flushLoop()`. 
* When `signal.set()` runs during a batch, it **does not schedule immediately**; it marks dependents and adds them to `_BATCH_QUEUE`. 

## Gotchas + best practices

* `batch()` is **nestable** (depth counter). Only the outermost exit flushes. 
* Don’t confuse `batch()` with “don’t track.” Tracking still happens normally; use `untrack()` / `peek()` when needed (see Recipe 17.4). 

---

# **17.4 Recipe: Cancelable Async Work with watch() + onInvalidate()**

## Scenario

Classic “typeahead search”:

* user types quickly
* you start a fetch per change
* you must cancel stale requests and ignore stale results

## Code

```js
import { signal, watch } from "./reactivity.js";

const query = signal("");

const stop = watch(
  query,
  async (q, prev, onInvalidate) => {
    // Cancel the previous request when query changes again
    const controller = new AbortController();
    onInvalidate(() => controller.abort());

    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, {
        signal: controller.signal,
      });
      const json = await res.json();
      console.log("results for", q, json);
    } catch (err) {
      // AbortError is expected during rapid input
      if (err?.name !== "AbortError") console.error(err);
    }
  },
  {
    immediate: true,
    flush: "post", // run callback via nextTick() so it happens after the scheduler reaches idle
  }
);

// Demo update:
query.set("rawnode");

// Later:
// stop();
```

## Explanation

* `watch()` provides `onInvalidate(fn)` to store a cleanup function, and it maintains a token (`jobToken`) so only the newest job wins. 
* When `flush: "post"`, watch schedules the callback using `nextTick(job)` instead of running immediately. 

## Gotchas + best practices

* `watch()` callbacks run inside `untrack()`, so reading reactive state inside the callback won’t create accidental dependencies. 
* For very frequent input, you can combine `watch()` with your own debounce timer stored via `onInvalidate()`.

---

# **17.5 Recipe: Component/Route Lifetime Cleanup with effectScope() + onScopeDispose()**

## Scenario

You want a “mount/unmount” boundary:

* create effects, computed, watchers inside
* ensure everything is torn down automatically on unmount
* attach additional non-reactive cleanups

## Code

```js
import { effectScope, signal, effect, onScopeDispose, nextTick } from "./reactivity.js";

function mountTicker() {
  const scope = effectScope(); // not detached: would be owned by a parent scope if one exists
  const tick = signal(0);

  scope.run(() => {
    // Effects created inside a running scope are auto-registered to it
    effect(() => console.log("tick =", tick()));

    const id = setInterval(() => tick.set((n) => n + 1), 250);
    onScopeDispose(() => clearInterval(id));
  });

  return {
    tick,
    unmount() {
      scope.stop();
    },
  };
}

const t = mountTicker();
await nextTick();

// later:
t.unmount();
```

## Explanation

* `effectScope()` records disposers and cleanups, and `stop()` runs them in reverse order. 
* `onScopeDispose(fn)` registers additional cleanup functions on the current active scope. 
* `effect()` and `computed()` auto-register their disposer/stop function to `CURRENT_SCOPE` when one is active. 

## Gotchas + best practices

* Use `effectScope(true)` (“detached”) when you’re building a reusable subtree that shouldn’t be auto-owned by whatever scope is currently active. 
* Always put timers, subscriptions, sockets, etc. behind `onScopeDispose()` so teardown is deterministic. 

---

# **17.6 Recipe: Transitions + Pending UI (startTransition, useTransition)**

## Scenario

You’re about to mount or compute something expensive, and you want:

* effects created during that phase to be **low priority by default**
* a **pending signal** you can use for UI state (spinner, disabled button, etc.)

## Code

```js
import { useTransition, effectScope, effect, signal, nextTick } from "./reactivity.js";

const route = signal("home");
const [pending, beginTransition] = useTransition();

let pageScope = null;

function mountRoute(name) {
  const scope = effectScope(true); // detached scope for this "page"
  scope.run(() => {
    // Effects created during beginTransition(...) default to low priority
    effect(() => {
      console.log("Mounted route:", name);
    });
  });
  return scope;
}

function navigate(to) {
  beginTransition(() => {
    if (pageScope) pageScope.stop();

    route.set(to);
    pageScope = mountRoute(to);
  });
}

effect(() => {
  console.log("pending =", pending(), "| route =", route());
});

navigate("dashboard");
await nextTick();
```

## Explanation

* `startTransition(fn)` increments a transition depth counter and ensures pending low-lane work progresses by scheduling a flush after it completes. 
* `effect()` defaults `_priority` to `"low"` when created while `TRANSITIONS > 0`. 
* `useTransition()` exposes a `pending` signal and resets it via `nextTick(...)` after the scheduler becomes idle. 

## Gotchas + best practices

* Transition priority affects **effects created during the transition** (default low). It does not retroactively change the priority of effects created earlier. 
* Use transitions primarily for “mount work” and “big derived caches,” not for every small signal update.

---

# **17.7 Recipe: Reactive Map/Set Collections + Optional Ref-Unwrapping Wrappers**

## Scenario

You want reactive collections without breaking JS brand checks:

* reactive `Map` for caches, indices, key/value stores
* reactive `Set` for selections
* optional “proxyRefs-style” unwrapping for Map/Set **values**

## Code: reactive Map basics

```js
import { reactive, effect } from "./reactivity.js";

const counts = reactive(new Map([["apples", 1]]));

effect(() => {
  // keys() iteration is tracked
  console.log("keys:", [...counts.keys()].join(", "));
  console.log("apples:", counts.get("apples"));
});

counts.set("apples", 2);
counts.set("bananas", 3);
counts.delete("bananas");
```

## Code: Map values as refs + proxyMapRefs() for unwrapping + write-through

```js
import { reactive, ref, effect, proxyMapRefs } from "./reactivity.js";

const prices = reactive(new Map([["apple", ref(1.25)]]));

// Core semantics: Map.get returns the ref (no auto-unwrapping in collections)
const pricesUnwrapped = proxyMapRefs(prices);

effect(() => {
  console.log("apple price =", pricesUnwrapped.get("apple")); // number, unwrapped
});

// writeThrough (default true): if an existing value is a ref, set() updates ref.value
pricesUnwrapped.set("apple", 1.5);
```

## Code: Set identity warning (dev) and optional proxySetRefs() for iteration unwrapping

```js
import { reactive, ref, proxySetRefs } from "./reactivity.js";

const selected = reactive(new Set([ref("a")]));

// NOTE: Sets are identity-based; has/delete with unwrapped values won't match ref identities.
selected.has("a"); // false (and may warn in dev)

// proxySetRefs() unwraps values during iteration/forEach,
// but it intentionally does NOT change has()/delete() identity semantics.
const selectedIter = proxySetRefs(selected);

for (const v of selectedIter) {
  console.log("iter value:", v); // "a"
}
```

## Explanation

* Map/Set are proxied using **brand-safe instrumentations** that track per-key reads and iteration keys. 
* `proxyMapRefs()` unwraps ref values for `.get()` and iteration, and supports write-through on `.set()` when the existing value is a ref (default `writeThrough: true`). 
* `proxySetRefs()` unwraps on iteration/forEach but explicitly does not “fix” identity semantics of `has()`/`delete()`. 

## Gotchas + best practices

* If you store refs in Sets, remember: **identity rules** apply. This module even includes a dev-only warning to help catch this pitfall. 
* For large Maps/Sets, prefer watching specific keys (`map.get(k)`) rather than iterating the whole collection in an effect.

---

# **17.8 Recipe: “Setup State” Ergonomics with proxyRefs() / reactiveRefs()**

## Scenario

You’re building an object of state that includes refs/signals, but you want:

* `state.foo` to read as a plain value (auto-unwrapped)
* assignments like `state.foo = 123` to write-through to `foo.value` if `foo` is a ref

## Code

```js
import { ref, reactiveRefs, effect } from "./reactivity.js";

const state = reactiveRefs({
  title: ref("Hello"),
  count: ref(0),
});

effect(() => {
  console.log("title =", state.title, "| count =", state.count);
});

// Write-through to underlying refs:
state.count += 1;
state.title = "Updated";
```

## Explanation

* `proxyRefs(obj)` unwraps refs on get and writes through to `.value`/`.set()` on assignment when the existing property is a ref and the new value is not. 
* `reactiveRefs(target)` is a convenience wrapper: `proxyRefs(reactive(target))`. 

## Gotchas + best practices

* `proxyRefs()` is a **shallow ergonomic wrapper**. Deep nested structures still follow reactive proxy rules (including “arrays don’t auto-unwrap refs at numeric indices”). 
* If you need to preserve refs as refs (no unwrapping), don’t wrap with `proxyRefs()`.

---

# **17.9 Recipe: Instrumentation & Debugging with install() Plugins**

## Scenario

You want runtime visibility:

* log signal writes
* see effect scheduling and runs
* observe “scheduler idle” moments
* capture errors without breaking the runtime

## Code

```js
import { install, signal, effect, nextTick } from "./reactivity.js";

const off = install({
  onSignalCreate({ node }) {
    console.log("[signal create]", node.name);
  },
  onSignalSet({ node, next, forced }) {
    console.log("[signal set]", node.name, "=>", next, forced ? "(forced)" : "");
  },
  onEffectSchedule({ task, lane }) {
    console.log("[effect scheduled lane]", lane, task);
  },
  onEffectRun({ node }) {
    console.log("[effect run]", node.name);
  },
  onEffectDispose({ node }) {
    console.log("[effect dispose]", node.name);
  },
  onIdle({ at }) {
    console.log("[scheduler idle]", new Date(at).toISOString());
  },
  onError(err) {
    console.error("[reactivity error]", err);
  },
});

const count = signal(0, { name: "count" });

const dispose = effect(() => {
  console.log("count =", count());
});

count.set(1);
count.trigger();

await nextTick();

dispose();
off();
```

## Explanation

* `install(plugin)` accepts:

  * a plain object plugin (added directly), or
  * a factory function that returns an object of hooks. 
* Hooks are invoked through a safe plugin bus; plugin errors are swallowed so they never break the runtime. 
* The scheduler emits an `onIdle` hook after all work drains, and also drains `nextTick()` callbacks there. 

## Gotchas + best practices

* Keep hooks lightweight — they can run *a lot* in a reactive-heavy app.
* Prefer sampling and aggregation over logging every event in production.

---

## Chapter 17 Summary

You now have production-grade patterns for:

* derived state with `computed()`
* effects with cleanup and deterministic flushing via `nextTick()`
* atomic multi-updates via `batch()`
* cancelable async side-effects with `watch(..., onInvalidate)`
* component/route teardown via `effectScope()` + `onScopeDispose()`
* transition-aware mounting with `startTransition()` / `useTransition()`
* Map/Set reactivity plus optional ref-unwrapping wrappers
* “setup state” ergonomics via `proxyRefs()` / `reactiveRefs()`
* observability through `install()` plugins

---

Reply: “Begin Chapter 18” to continue.

# **RawNode Reactive — `resources/assets/js/reactive/libs/reactivity.js` Documentation**

## **CHAPTER 3 — Mental Model: Fine‑Grained Graph + Cooperative Scheduler**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **3.1 What this chapter gives you**

This chapter explains **how the engine actually works** at runtime:

* how dependencies are tracked (who subscribes to what)
* how updates propagate (signals → computeds → effects)
* how work is scheduled (high/normal/low lanes + idle detection)
* how batching + transitions change scheduling behavior
* how scopes + cleanups prevent leaks in long‑lived apps

Everything below is grounded directly in `reactivity.js`. 

---

# **3.2 The core idea: a dependency graph made of 3 node types**

RawNode Reactive is **fine-grained**: instead of “rerendering a component tree”, it updates only the **effects** that depend on the **exact signals/keys** you touched.

## **3.2.1 Producers vs consumers**

| Concept      | What it is           | Engine role                                            |
| ------------ | -------------------- | ------------------------------------------------------ |
| **Signal**   | A value container    | **Producer** (can be read + set)                       |
| **Computed** | A derived value      | **Both**: consumer of sources, producer for dependents |
| **Effect**   | A side-effect runner | **Consumer** (reacts to changes)                       |

✅ Confirmed: `signal()` builds a node with `value` and `subs: Set<EffectNode|ComputedNode>`. 
✅ Confirmed: `computed()` has `_sources` (its dependencies) and `_subs` (its dependents). 
✅ Confirmed: `effect()` stores dependency sets in `_deps` and schedules a `_runner`. 

---

# **3.3 Dependency tracking: how “who depends on what” is recorded**

The engine tracks dependencies using a **single global “current consumer”** concept.

## **3.3.1 The tracking state**

Internally there is:

* `CURRENT`: the currently running consumer node (an effect or computed)
* `STACK`: a stack of nested consumers
* `TRACKING`: a flag used by `untrack()` and `peek()` to temporarily disable dependency collection 

## **3.3.2 What happens when you read a signal**

When you call a signal getter (the function returned by `signal()`):

1. If `TRACKING === true` and `CURRENT !== null`, the signal:

   * adds `CURRENT` into its subscriber set (`node.subs`)
   * adds the signal’s subscriber set into the consumer’s dependency list (`CURRENT._deps` or `CURRENT._sources`) 

That’s the key trick: **consumers store references to “subscriber sets”**, so they can later unsubscribe efficiently.

✅ Confirmed: signal reads link `node.subs.add(CURRENT)` and `(CURRENT._deps ? CURRENT._deps : CURRENT._sources).add(node.subs)`. 

## **3.3.3 What happens when you read a computed**

Reading a computed:

* registers the same consumer link: computed adds `CURRENT` to its `_subs`
* ensures computed is evaluated if dirty (`_dirty === true`) 

✅ Confirmed: computed read wires dependents + triggers lazy evaluation. 

---

# **3.4 Update propagation: signals set → computeds dirty → effects scheduled**

This section describes the exact “domino chain”.

## **3.4.1 Signal writes mark subscribers**

`signal.set(next)`:

1. Calculates the next value (`next` can be a value or an updater function)
2. Compares with the current value using `equals` (default: strict `===`)
3. If changed:

   * stores new value
   * calls plugin hook `onSignalSet`
   * notifies subscribers (effects + computeds) 

✅ Confirmed: `equals` default is `a === b`; custom `opts.equals` is supported. 
✅ Confirmed: signal updates call `_call("onSignalSet", { node, next: n })`. 

## **3.4.2 Computeds don’t schedule themselves (dependents do)**

When a signal notifies a computed:

* the computed is marked dirty (`sub._dirty = true`)
* the computed’s dependents are marked `_needsSchedule = true`
* then the engine schedules those dependents via `scheduleNodeIfNeeded()` 

This is intentional: a computed is **lazy**. It only recomputes when *read*, but its dependents (effects/other computeds) still need to run when its inputs change.

✅ Confirmed: `scheduleNodeIfNeeded()` schedules dependents when passed a computed node. 

## **3.4.3 Effects are scheduled via `_needsSchedule` + `_scheduled`**

Effects are never run immediately by signal writes unless:

* you created them with `opts.sync === true` (run synchronously on creation), or
* you’re inside your own synchronous code path and call the runner manually (not a public API pattern)

The normal flow is:

* signal write sets `effect._needsSchedule = true`
* `scheduleNodeIfNeeded(effect)` checks:

  * not already scheduled
  * needs schedule
* then queues `effect._runner` into the scheduler lane 

✅ Confirmed: effect scheduling uses `_needsSchedule` and `_scheduled` flags. 

---

# **3.5 Lazy computed evaluation + leak prevention**

Computeds are lazy and have a built‑in “detach when unused” optimization.

## **3.5.1 Lazy evaluation contract**

A computed has `_dirty: true` initially and re-evaluates only when read.

* read:

  * registers dependents
  * calls `evaluate()` if dirty
  * returns cached `_value` 

✅ Confirmed: computed read evaluates only when `_dirty === true`. 

## **3.5.2 “Detach when unused” (unless keepAlive)**

When a computed’s sources change, the computed’s internal runner:

* marks `_dirty = true`
* if `keepAlive !== true` **and** it has no subscribers (`_subs.size === 0`), it unsubscribes from sources and stops holding references 

This prevents “dangling computeds” from keeping large graphs alive.

✅ Confirmed: unused computeds unsubscribe unless `opts.keepAlive === true`. 

> Tip
> Use `keepAlive: true` on computeds that must stay subscribed even when temporarily unused (e.g., you cache it and read it later). 

---

# **3.6 The cooperative scheduler: lanes, budgets, and idle**

RawNode Reactive uses a small scheduler with **three priority lanes**:

* `high` (lane 0)
* `normal` (lane 1)
* `low` (lane 2) 

Work is queued into lane Sets (`Set` preserves insertion order), and flushes happen in time‑sliced loops. 

## **3.6.1 The flow (ASCII diagram)**

```text
signal.set()
  └─ marks subscribers (_needsSchedule / _dirty)
      └─ scheduleNodeIfNeeded()
          └─ scheduleTask(effectRunner, priority)
              └─ microtask → flushLoop()
                  ├─ drain HIGH (bounded by maxRunsPerSlice)
                  ├─ drain NORMAL (time budget sliceBudgetMs)
                  ├─ drain LOW (time budget sliceBudgetMs)
                  └─ if work remains → yield (rIC/rAF) → continue
                         └─ when empty → onIdle hook → drain nextTick queue
```

✅ Confirmed in `scheduleTask()` + `flushLoop()` + idle drain behavior.  

## **3.6.2 “Deduping” is automatic**

`scheduleTask(task)` only queues a task if it isn’t already present in the lane Set.

That means repeated signal writes inside one turn tend to schedule each effect **once**, not N times. 

## **3.6.3 Time slicing + yielding**

`flushLoop()` processes:

1. **HIGH** lane: drains without time budget, but bounded by `SCHED.maxRunsPerSlice` to reduce starvation risk.
2. **NORMAL** lane: drains until it hits the slice budget (`SCHED.sliceBudgetMs`) or max runs.
3. **LOW** lane: drains only while budget remains.
4. If work remains:

   * yields to `requestIdleCallback` (if available) with `{ timeout: 16 }`
   * otherwise yields to `requestAnimationFrame`
   * then continues via microtask scheduling 

✅ Confirmed: lane draining rules + yield strategy. 

### About “aging”

There is an `SCHED.agingMs` threshold and a check for “waited too long” tasks, but **the current code does not actually re-lane/promote the task**; the comment indicates intent, but the behavior is effectively “run it now (already in hand)”. 

* ✅ Confirmed: `agingMs` exists and is checked.
* ⚠️ Needs verification: priority promotion is not implemented in the shown logic.

## **3.6.4 Idle detection + `nextTick()`**

When the scheduler becomes empty:

* it microtasks an “idle notification”
* calls plugin hook `onIdle`
* drains a `nextTick()` queue 

`nextTick(fn?)` returns a Promise that resolves:

* immediately on the next microtask if no work is queued and the scheduler isn’t flushing
* otherwise after the scheduler reaches idle and drains the nextTick queue 

✅ Confirmed: `nextTick()` is “scheduler idle aware”. 

---

# **3.7 Batch: controlled fanout (N writes → 1 scheduling pass)**

`batch(fn)` increments a batch depth counter.

During a batch, signal writes do **not** schedule effects immediately. Instead they:

* mark effects as needing schedule
* accumulate them into `_BATCH_QUEUE` 

When the outermost batch exits:

* a microtask schedules all nodes in `_BATCH_QUEUE`
* clears `_BATCH_QUEUE`
* calls `flushLoop()` to process them 

✅ Confirmed: batched scheduling is deferred until `BATCH === 0`. 

### Example: batching collapses multiple writes

```js
import { signal, effect, batch } from "./reactivity.js";

const count = signal(0);

effect(() => {
  console.log("count =", count());
});

batch(() => {
  count.set(1);
  count.set(2);
  count.set(3);
});

// Expected: effect runs once (after the batch), printing "count = 3"
```

Why: each `set()` marks the effect, but scheduling happens after batch exit.  

---

# **3.8 Transitions: default low-priority effects**

Transitions are a lightweight way to route reactive work into the **low priority lane**.

## **3.8.1 What `startTransition(fn)` does**

* increments `TRANSITIONS`
* runs `fn()`
* decrements `TRANSITIONS`
* microtasks `flushLoop()` to ensure low lane work continues 

✅ Confirmed: transitions “nudge” low lane flushing. 

## **3.8.2 Effects created inside a transition default to `low` priority**

When you create an effect:

* priority is `opts.priority` if provided
* otherwise it is `"low"` if `TRANSITIONS > 0`
* otherwise `"normal"` 

✅ Confirmed: transition depth influences default effect priority. 

### Example: create a low-priority effect during a transition

```js
import { signal, startTransition, effect } from "./reactivity.js";

const q = signal("");

startTransition(() => {
  // Because we're inside a transition, this effect defaults to low priority.
  effect(() => {
    console.log("Search query:", q());
  });
});

q.set("rawnode");
```

---

# **3.9 Cleanup model: effect cleanups, `onCleanup()`, and effect scopes**

## **3.9.1 Effect cleanup lifecycle**

An effect has a `_cleanup` slot.

On each run, the effect:

1. resets `_scheduled = false`
2. runs cleanup (if set)
3. unsubscribes from previous deps
4. re-tracks deps by running the function
5. if the function returns a function, that return value becomes `_cleanup` 

✅ Confirmed: cleanup runs before every rerun and on dispose. 

## **3.9.2 `onCleanup(fn)` composes cleanups (stacking)**

`onCleanup(fn)` attaches to the **currently running consumer** (typically an effect).

If there is already a cleanup, it composes:

* previous cleanup runs first
* then the new cleanup runs 

✅ Confirmed: cleanup composition preserves registration order. 

> Warning
> If your effect function **returns a cleanup function**, that return value becomes `_cleanup` and can override what `onCleanup()` set earlier in the same run (because the assignment happens after `fn()` returns). Prefer one style consistently (either return cleanup, or use `onCleanup`).  

## **3.9.3 Effect scopes: `effectScope()` + `onScopeDispose()`**

Effect scopes are Vue-like groupings for lifecycle management.

* `effectScope(detached = false)` creates a scope object with:

  * `run(fn)` to set `CURRENT_SCOPE`
  * `stop()` to dispose everything registered inside
* If not detached, a child scope is automatically stopped when its parent stops. 

Effects and computeds created inside a scope automatically register their disposer/stopper into the current scope.  

✅ Confirmed: effects call `CURRENT_SCOPE._record(dispose)` when active. 
✅ Confirmed: computeds register `stop()` in the scope. 

### Example: scope teardown prevents leaks

```js
import { effectScope, signal, effect } from "./reactivity.js";

const count = signal(0);

const scope = effectScope();
scope.run(() => {
  effect(() => {
    console.log("scoped effect:", count());
  });
});

count.set(1); // logs
scope.stop();
count.set(2); // does NOT log (effect disposed)
```

---

# **3.10 Deep reactivity mental model: `reactive()` uses per-key signals**

RawNode’s `reactive()` is not “magic”; internally it uses **signals as per-key version counters**.

## **3.10.1 Per-target dependency store**

Each reactive target gets a dependency store:

* `PROXY_SIGS: WeakMap<Target, { prim: Map<Key, Signal>, obj: WeakMap<object|function, Signal> }>` 

That means each property key can have its own signal-like “version”.

✅ Confirmed: `getKeySignal(target, key)` creates `signal(0)` counters lazily. 

## **3.10.2 Property reads track a key; writes trigger the key**

* `_track(target, key)` reads the key signal (registering the current consumer)
* `_trigger(target, key, type, alsoIterate)` increments the key signal and sometimes an iteration signal 

✅ Confirmed: `_track()` depends on `TRACKING && CURRENT`. 
✅ Confirmed: `_trigger()` increments the per-key signal and iteration signals for adds/deletes/clear. 

## **3.10.3 Iteration tracking (arrays, objects, Map/Set)**

The engine uses special symbols:

* `ITERATE_KEY`: invalidates `for...in`, `Object.keys`, `Map/Set` iteration, etc.
* `CLEAR_KEY`: allows “react to clear()” without fanning out every key subscriber
* `MAP_KEY_ITERATE_KEY`: `Map.keys()` iteration is tracked separately from value iteration 

✅ Confirmed: object proxy `ownKeys()` tracks `ITERATE_KEY`. 
✅ Confirmed: Map keys iteration uses `MAP_KEY_ITERATE_KEY` so value-only updates don’t retrigger key watchers. 

> Note
> This design gives you “fine-grained by key” reactivity for objects and “fine-grained by operation” reactivity for collections, while staying brand-safe for Map/Set methods. 

---

# **3.11 Plugin hooks: observing the engine safely**

The module includes a small plugin bus.

## **3.11.1 Installing plugins**

`install(plugin)` accepts:

* a plain object plugin (added directly)
* or a factory function plugin that receives a frozen API shape and can return an object plugin 

Plugins are stored in a Set and called via `_call(hook, payload)`.

✅ Confirmed: plugin errors are swallowed and must not break runtime. 

## **3.11.2 Hook points you can rely on**

The hook names used by the runtime include:

* `onSignalCreate`, `onSignalSet`
* `onEffectSchedule`, `onEffectRun`, `onEffectDispose`
* `onComputeStart`, `onComputeEnd`
* `onIdle`
* `onError` (see note below)  

### Important nuance about `onError`

`handleError()` calls `_call("onError", err, info || {})`, but `_call()` only accepts `(hook, payload)`, so **plugins receive only the error object** as payload (the `info` argument is not forwarded by `_call`). 

If you need context, you can still capture it from other hooks (like `onEffectRun`, `onComputeStart`, etc.) or by wrapping your own userland calls.

---

# **3.12 Performance notes (mental-model level)**

* **Signal writes are proportional to subscriber count.** A signal notifies by iterating `subs`. (So “hot” signals should be designed thoughtfully.) 
* **Scheduler dedupes tasks per lane** because lane queues are `Set`s. Repeated invalidations collapse naturally. 
* **Reactive proxy tracking is per-key.** Reading `state.a` should not invalidate consumers of `state.b` (separate key signals). 
* **Deep watches are expensive by design** (they traverse). Save them for when you truly need structural observation. 

---

# **3.13 Summary**

You should now have a clear “machine model”:

* Reads register dependencies via a global `CURRENT` consumer.
* Writes mark dependents (`_dirty` / `_needsSchedule`) and enqueue effect runners.
* Computeds stay lazy but fan out scheduling to dependents.
* The scheduler runs tasks in high/normal/low lanes with time slicing and idle detection.
* `batch()` defers fanout; `startTransition()` biases default effect priority to low.
* Scopes (`effectScope`) + cleanups (`onCleanup`, disposers) are the official leak-prevention path.

---

Reply: **“Begin Chapter 4”** to continue.

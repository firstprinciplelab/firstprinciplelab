# **RawNode Reactive — resources/assets/js/reactive/libs/reactivity.js Documentation**

## **CHAPTER 8 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **8.1 Purpose**

This chapter explains how `reactivity.js` stays fast under real UI pressure, and what patterns help you keep it that way.

You’ll learn:

* Where the hot paths are (signals, effects, computeds, proxy tracking, scheduler)
* What is effectively **O(1)** vs **O(n subscribers / n deps / n keys)**
* How to **batch**, **prioritize**, and **avoid deep traversal traps**
* How to structure your reactive graph for predictable performance

---

# **8.2 The Performance Model**

At a high level, `reactivity.js` is optimized around two ideas:

1. **Fine-grained invalidation**: only consumers that *actually subscribed* to a signal/computed are notified. Signals store their subscribers in a `Set`, and reads link the current consumer to that subscriber set. 

2. **Cooperative scheduling**: effects don’t run immediately by default. They schedule into a **3-lane priority scheduler** (high / normal / low) and flush in time-sliced chunks to avoid long blocking work. 

This combination is why the engine typically scales with **the size of the relevant dependency graph**, not with your entire application.

---

# **8.3 Complexity Cheat Sheet**

These are practical “what does it cost?” rules, derived from how the module actually stores dependencies and schedules work.

| Operation                    |                      Typical Cost | Why                                                                                                             |
| ---------------------------- | --------------------------------: | --------------------------------------------------------------------------------------------------------------- |
| `sig()` read                 |                          **O(1)** | Reads return a stored value; if tracking, it does a couple of `Set.add(...)` operations.                        |
| `sig.set(v)` write           |               **O(#subscribers)** | Iterates `node.subs` and marks/schedules dependents.                                                            |
| Effect re-run                |        **O(#deps read last run)** | Each run unsubscribes from all previous dep-sets (`depSet.delete(node)`), then re-subscribes by reading again.  |
| `computed()` cached read     |                          **O(1)** | Returns `_value` unless `_dirty` is true.                                                                       |
| `computed()` invalidation    |      **O(#computed subscribers)** | Marks dirty and fans out to `_subs` (dependents).                                                               |
| Reactive proxy property read | **O(1)** (plus lazy dep creation) | Tracks per-key “version counter” signals; first access can allocate a dep signal.                               |
| Deep watch traversal         |       **O(size of object graph)** | `_traverse()` walks arrays, objects, Maps, Sets recursively.                                                    |
| Scheduler flush slice        |                       **bounded** | `maxRunsPerSlice` and `sliceBudgetMs` cap work before yielding.                                                 |

> Tip
> When performance drops, the usual culprit isn’t “signals are slow” — it’s that an effect (or deep watch) subscribed to *too much* and now has an expensive fanout/unsubscribe cycle.

---

# **8.4 Scheduler Performance: Lanes, Budgets, and Yielding**

## **8.4.1 The three lanes**

The internal scheduler routes tasks into one of three lanes:

* `high`
* `normal`
* `low`

Lane selection is simple string matching: `"high"` → high lane, `"low"` → low lane, anything else → normal lane. 

## **8.4.2 Deduping: why “schedule storms” don’t explode**

Each lane is a `Set`, and `scheduleTask()` only enqueues the task if it’s not already present (`q.has(task) === false`). 

This matters because multiple signal writes in the same turn often try to schedule the same effect runner — dedupe ensures the task stays **one queued entry** instead of many.

## **8.4.3 Slice budgeting & yielding**

The scheduler uses small tunables:

* `sliceBudgetMs: 7`
* `maxRunsPerSlice: 250`
* `agingMs: 40` (tracked; aging currently does not “move lanes”, but the timestamp is recorded) 

Flush behavior:

1. Drain **HIGH** lane first (bounded by `maxRunsPerSlice`). 
2. Run **NORMAL** lane with a time deadline (`start + sliceBudgetMs`). 
3. Run **LOW** lane if time remains. 
4. If there is still work, **yield** via `requestIdleCallback` (if available) or `requestAnimationFrame`, and continue later. 

## **8.4.4 “Idle” and `nextTick()`**

When the queues become empty, the scheduler fires an idle microtask that:

* calls the plugin hook `onIdle`
* drains the `_nextTickQ` queue 

`nextTick(fn?)` resolves:

* **immediately on a microtask** if nothing is queued and the scheduler isn’t currently flushing 
* otherwise, it pushes into `_nextTickQ` and ensures a flush happens 

This makes `nextTick()` a reliable “after reactive work settles” boundary.

---

# **8.5 Batching: The Biggest Win for Real Apps**

Batching is the primary tool to avoid wasted intermediate runs.

## **8.5.1 What batching actually does**

When `BATCH > 0`, `signal.set(...)` does **not** schedule effects immediately. Instead, it:

* marks dependents (`_needsSchedule = true`)
* pushes them into `_BATCH_QUEUE` (a `Set`) 

When the batch exits (`BATCH` returns to 0), a microtask runs that:

* schedules all nodes touched in the batch (`scheduleNodeIfNeeded`)
* clears `_BATCH_QUEUE`
* triggers a flush loop 

## **8.5.2 Example: avoiding intermediate reruns**

```js
import { signal, effect, batch, nextTick } from "./reactivity.js";

const first = signal("A");
const last = signal("Z");

let runs = 0;

// sync: true => runs immediately now, then reruns on changes
effect(
  () => {
    runs++;
    // one effect depends on both
    console.log("name:", first(), last());
  },
  null,
  { sync: true }
);

// Without batching, you can observe intermediate states
first.set("John");
await nextTick(); // allow scheduler to flush
last.set("Smith");
await nextTick();

console.log("runs (no batch):", runs);

// Reset
runs = 0;

// With batching: dependents schedule once after the batch
batch(() => {
  first.set("Ada");
  last.set("Lovelace");
});
await nextTick();

console.log("runs (batch):", runs);
```

Why this works:

* In batch mode, both sets land in the `_BATCH_QUEUE` (deduped), and scheduling happens once at batch end. 

> Tip
> Use `batch()` around “transactional” updates (form commits, route changes, multi-signal model updates).

---

# **8.6 Computed Performance: Caching, Fanout, and Auto-Detaching**

Computeds are optimized for:

* **lazy evaluation** (only compute when read)
* **cache reuse** until a dependency changes
* **optional auto-detach** when unused

## **8.6.1 Auto-detach prevents “unused computed leaks”**

When a computed’s dependencies change, it becomes dirty and runs its internal `_runner`. If it has **no subscribers** and `keepAlive` is **not** enabled, it detaches from sources to avoid holding references forever. 

That line is one of the most important memory/perf safeguards in the module.

## **8.6.2 Use `keepAlive` only when you mean it**

If you create computeds that are temporarily unused (common in conditional UI), the default behavior avoids keeping them “wired in” forever. 

`keepAlive: true` trades memory for stability — it prevents auto-detach (useful when you know it will be re-used constantly and the resubscribe cost matters). 

### Example: `keepAlive` for stable derived state

```js
import { signal, computed, effect } from "./reactivity.js";

const count = signal(0);

const doubled = computed(() => count() * 2);
const doubledKeepAlive = computed(() => count() * 2, null, { keepAlive: true });

const stop = effect(() => {
  console.log("doubled:", doubled());
  console.log("doubledKeepAlive:", doubledKeepAlive());
});

// Later...
stop(); // now both computeds have no subscribers
count.set(1); // keepAlive may keep sources subscribed; default may detach when invalidated
```

> Note
> Computeds are lazy: if you never read them, they won’t evaluate and won’t subscribe. Evaluation happens on read if `_dirty` is true. 

---

# **8.7 Reactive Proxy Performance: Where the Time and Memory Go**

Reactive proxies are “Vue-grade” in spirit: cached proxies, iteration tracking, readonly/shallow variants, and specialized Map/Set instrumentation.

The key performance idea:

> “Track *per property/key* using a lightweight version-counter signal, created lazily.”

## **8.7.1 Per-key dependency signals (lazy creation)**

For proxied objects/collections, dependencies are stored per-target in `PROXY_SIGS`, and each key gets a signal created only when needed:

* primitives keys → `Map`
* object/function keys → `WeakMap`
* dep signal is `signal(0)` (a version counter) 

Reading a key calls `_track(target, key)`, which reads that version signal. 

Writing triggers `_trigger(target, key, ...)`, which increments the version signal, and sometimes also increments an iteration key. 

### Practical implication

* Accessing *many distinct keys* over time creates many small dep signals.
* This is usually fine, but it’s not free: large “key spaces” create more dependency nodes.

## **8.7.2 Iteration tracking is explicit (and optimized)**

The module uses special keys:

* `ITERATE_KEY` for generic iteration dependencies
* `CLEAR_KEY` so Map/Set `.clear()` can invalidate “key-specific readers” without fanning out every key dep
* `MAP_KEY_ITERATE_KEY` to separate `map.keys()` tracking from `values()/entries()/forEach()` tracking 

This helps avoid unnecessary reruns. For example, observers of `map.keys()` don’t have to rerun when only a value changes.

### Example: `Map.keys()` observers don’t rerun on value-only updates

```js
import { reactive, effect } from "./reactivity.js";

const m = reactive(new Map([["a", 1]]));

effect(() => {
  console.log("keys:");
  for (const k of m.keys()) console.log(" -", k);
});

effect(() => {
  console.log("values:");
  for (const v of m.values()) console.log(" -", v);
});

// Value-only update (same key)
m.set("a", 2);
```

Why it behaves well:

* `keys()` tracking uses `MAP_KEY_ITERATE_KEY`, distinct from general iteration. 
* Value updates don’t necessarily need to invalidate key iteration observers.

## **8.7.3 Choose the right proxy depth**

You have four main proxy constructors:

* `reactive()` (deep)
* `shallowReactive()`
* `readonly()` (deep but read-only)
* `shallowReadonly()` 

### Fastest patterns

* Prefer **shallow** proxies for large nested trees where you only care about top-level changes.
* Prefer **readonly** wrappers for “derived view models” to prevent accidental writes (still tracks reads, but blocks writes). 

## **8.7.4 Skip proxying entirely with `markRaw()`**

`markRaw(obj)` sets an internal skip flag so `_createReactive()` returns the object as-is. 

```js
import { reactive, markRaw } from "./reactivity.js";

const expensiveThing = markRaw({
  // large, stable object you never want proxied
  cache: new Array(10_000).fill(0),
});

const state = reactive({
  expensiveThing,
  counter: 0,
});
```

> Tip
> `markRaw()` is a real performance lever when you have large immutable payloads, third‑party objects, or “data blobs” you only pass through.

---

# **8.8 Watchers and Hook Shapes: Avoiding the Deep Traversal Trap**

## **8.8.1 `watchEffect()` flush controls priority**

`watchEffect()` maps `flush` → scheduling strategy:

* `flush: "pre"` → `priority: "high"`
* `flush: "post"` → `priority: "low"`
* `flush: "sync"` (or `opts.sync`) → synchronous execution 

That means you can intentionally push expensive work into the low lane.

```js
import { watchEffect } from "./reactivity.js";

// Run in low lane (after higher-priority work)
watchEffect(
  () => {
    // expensive derived work, analytics, etc.
  },
  { flush: "post" }
);
```

## **8.8.2 `watch()` defaults to deep traversal for plain objects**

`watch(source, cb)` sets `deepDefault` to true when the source is:

* an object
* not an array
* not a ref
* not a function 

When `deep` is enabled, the watch effect calls `_traverse(v)` to walk the entire structure. 

`_traverse` recursively walks:

* arrays
* Maps (both keys and values)
* Sets
* plain objects via `Object.keys` 

### Performance guidance for `watch()`

* ✅ Prefer `watch(() => state.someKey, cb)` over `watch(state, cb)` on large objects.
* ✅ Prefer `watch([a, b, c], cb)` for small dependency sets.
* ⚠️ Avoid default-deep watches on large reactive trees unless you truly need it.

## **8.8.3 React-like `useEffect` is intentionally dependency-array optimized**

When you call `useEffect(fn, depsArray)`, it uses `watch()` on `deps.map(...)`, and runs your callback inside `untrack()` — meaning the callback body does **not** create new reactive dependencies. 

It also defaults to `{ flush: "post" }` which routes into low-priority scheduling behavior. 

---

# **8.9 Dev-Mode & Plugin Overhead**

## **8.9.1 Dev graph tracking uses weak containers**

Signals, computeds, and effects are recorded in `WeakSet`s for dev tooling without preventing garbage collection. 

## **8.9.2 Plugins add hooks — keep them lean**

The module supports plugins and calls hooks like:

* `onSignalSet`
* `onEffectSchedule`
* `onEffectRun`
* `onIdle`
* `onError`

Plugin hooks are called inside try/catch so plugin failures don’t break runtime, but *they still cost time*. 

If you install instrumentation plugins in production, keep the hook bodies extremely light (increment counters, record timestamps, avoid allocations).

## **8.9.3 Deep warnings can be O(n) (dev-only)**

The Set identity mismatch warning scans the raw Set on failed `.has()` / `.delete()` cases to detect ref/unref identity surprises. This is guarded by `__DEV__` and warned once per Set instance. 

---

# **8.10 Optimization Checklist**

Use this as a “ship it fast” checklist.

### **Graph structure**

* Prefer **more small effects** over one huge effect that reads everything (unsubscribe cost scales with deps). 
* Use **computeds** for derived data; let effects subscribe to computeds instead of many raw signals. 

### **Scheduling**

* Use `batch()` for transactional updates and to avoid intermediate states. 
* Push non-urgent work to the **low lane** (`priority: "low"`, `watchEffect({ flush: "post" })`, `useEffect(...deps)`). 

### **Proxy performance**

* Use `shallowReactive()` for large nested trees where only top-level changes matter. 
* Use `markRaw()` for large immutable blobs or third-party objects. 

### **Watch performance**

* Avoid deep watches on large graphs; watch the smallest possible source. 

### **Debug tooling**

* Don’t ship heavy plugins in production unless you’ve measured the cost. 

---

# **8.11 Summary**

Performance in `reactivity.js` is mostly about:

* keeping subscriber sets small (subscribe to what you need)
* batching model updates (`batch`)
* controlling priority (high vs low lane via flush/priority)
* avoiding deep traversal when you don’t need it
* choosing proxy depth intentionally (deep vs shallow, reactive vs raw)

The engine provides the primitives; your job is shaping the dependency graph so “the right work runs at the right time.”

---

## **CHAPTER 8 COMPLETE**

Reply: **“Begin Chapter 9”** to continue.

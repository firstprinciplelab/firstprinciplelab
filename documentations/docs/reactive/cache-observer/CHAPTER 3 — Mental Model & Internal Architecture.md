# **RawNode Reactive — `resources/assets/js/reactive/libs/cache-observer.js` Documentation**

## **CHAPTER 3 — Mental Model & Internal Architecture**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter explains **how `cache-observer.js` works internally**, so you can:

* predict exactly **when events fire**
* understand **why updates are time-sliced** (and how that affects UI)
* reason about **key-level signals vs pattern observers**
* avoid subtle gotchas around **tags, invalidation, cross-tab, and SWR revalidation**

This is the “why it behaves this way” chapter—API specifics come later (Chapter 5+).

---

# **2. The Core Model: “Instrument a Cache, Then Project Signals + Events”**

`createCacheObserver(cache, opts)` does not create a new cache.

Instead, it:

1. **Validates** the input cache has at least `get()` and `set()`.
2. **Monkey-patches** (wraps) the cache’s methods in-place:

   * `cache.get`
   * `cache.set`
   * `cache.del` (if present)
   * `cache.invalidate` (if present)
   * `cache.clear` (if present)
3. Creates:

   * **key-level signals** (one signal per exact key)
   * **pattern observers** (glob/prefix/predicate/tag → “object of matching entries”)
   * an **event bus** (`onEvent`, `onMetric`, `onError`) with plugins
   * a **cooperative scheduler** with priority lanes and time budgets

> **✅ Confirmed:** The observer’s “reactivity” is derived from signals stored in a `Map` keyed by string keys, plus pattern observers that maintain a `signal(Object)` representing a “live view” of matching entries.

---

# **3. Lifecycle Flow (ASCII Diagram)**

Here’s the internal flow you should keep in your head:

```
                 ┌──────────────────────────┐
                 │ your code calls cache.*  │
                 └─────────────┬────────────┘
                               │
                               ▼
                    ┌───────────────────┐
                    │ patched method    │
                    │ (observedGet/Set) │
                    └───────┬───────────┘
                            │
       ┌────────────────────┼─────────────────────┐
       │                    │                     │
       ▼                    ▼                     ▼
┌──────────────┐   ┌─────────────────┐   ┌──────────────────┐
│ update key    │   │ update pattern  │   │ enqueue event     │
│ signal (s.set)│   │ observer output │   │ emit(ev,payload)  │
└──────┬────────┘   └───────┬─────────┘   └─────────┬────────┘
       │                    │                       │
       └────────────┬───────┴───────────────┬───────┘
                    ▼                       ▼
            ┌────────────────────────────────────┐
            │ cooperative scheduler (lanes/budget)│
            └────────────────────┬───────────────┘
                                 ▼
                  ┌─────────────────────────────┐
                  │ bus.call("onEvent" / metric)│
                  │ + plugins + handlers         │
                  └─────────────────────────────┘
```

Key takeaway:

* **Writes are not applied immediately everywhere.**
* They’re **enqueued** and **drained under a time budget**.

That’s how this module stays UI-friendly in large applications.

---

# **4. Core Internal Data Structures (What Exists in Memory)**

These are the important internal stores you’ll interact with indirectly:

| Structure          | Type                        | What it represents                              | Why it matters                                                                  |
| ------------------ | --------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------- |
| `keySignals`       | `Map<string, signal>`       | One signal per exact key                        | Powers exact-key `observe("k")`, `watch("k")`, and dependency-driven `select()` |
| `patternObservers` | `Set<{match,sig,lane,...}>` | Observers that maintain `{[key]:value}` outputs | Powers glob/prefix/predicate/tag observation                                    |
| `tagIndex`         | `Map<string, Set<string>>`  | Tag → keys                                      | Enables `{ tag: "..." }` observation and tag deps                               |
| `seenKeys`         | `Set<string>`               | Keys seen via `set()`                           | Used when `cache.has` is missing, and as fallback enumeration                   |
| `lastValue`        | `Map<string, any>`          | Last stored value per key                       | Used for `prev` in events and watch callbacks                                   |
| `inFlight`         | `Map<string, {p,ac}>`       | Active SWR fetches                              | Implements “singleflight” (one fetch per key)                                   |
| `lanes`            | `[high[], normal[], low[]]` | Scheduled work queues                           | Implements priority + fairness                                                  |
| `coalesceLow`      | `Map<string, fn>`           | Low-priority last-write-wins                    | Prevents “hit” spam and low lane thrash                                         |

> **Note:** The observer heavily optimizes for **incremental work**—it rarely rescans the entire cache unless it’s forced to (see pattern observer initial fill).

---

# **5. Cooperative Scheduling: Lanes, Budgets, and Yield Modes**

This module’s biggest architectural feature is its **cooperative scheduler**.

## **5.1 Lanes (Priority Levels)**

There are three lanes:

* **HIGH**: lane `0`
* **NORMAL**: lane `1`
* **LOW**: lane `2`

The drain loop processes in a fair order:

**HIGH → NORMAL → LOW**

…and stops once it hits the time budget.

> **✅ Confirmed:** This is not “run everything now.” It is “run as much as we can within `budgetMs`, then yield.”

## **5.2 Budget (`budgetMs`)**

`budgetMs` is clamped to:

* minimum: **1ms**
* maximum: **50ms**

This budget controls:

* event draining
* pattern observer initial scan chunk size (the “initial fill”)
* how frequently the scheduler yields (`microtask` / `raf` / `idle`)

## **5.3 Yield Mode (`schedule`)**

Scheduling mode is shared across the RawNode Reactive stack:

* `"microtask"` (default-ish)
* `"raf"`
* `"idle"`

Internally, the observer yields like this:

* `raf` → `requestAnimationFrame`
* `idle` → `requestIdleCallback` with a timeout
* otherwise → microtask (`Promise.resolve()`)

> **✅ Confirmed:** `createCacheObserver()` also **writes into the global helpers policy** via `setHelpersPolicy({ mode, sliceMs })`. This means your cache observer can influence how other stack modules time-slice work.

## **5.4 Low-Lane Coalescing (`fn.__id`)**

Low-lane tasks can be “collapsed” by assigning a stable ID:

```js
const f = () => emit("hit", { key, value }, "low");
f.__id = "hit:" + key; // coalesce key
enqueue(f, LOW);
```

If multiple low-lane events share the same ID, only the **latest** survives.

> **✅ Confirmed:** This is explicitly used for `"hit"` events, and also for low-lane pattern updates and low-lane watch callbacks.

---

# **6. Event Model: What Gets Emitted and Why**

The observer emits events through its internal bus. Consumers attach via `observer.on(eventName, handler)` or plugins.

## **6.1 Canonical Event Types**

These event names are used internally:

| Event        | Trigger                                 | Typical Lane | Payload shape (high-level) |
| ------------ | --------------------------------------- | -----------: | -------------------------- |
| `hit`        | `cache.get(k)` returns non-nullish      |          LOW | `{ key, value }`           |
| `miss`       | `cache.get(k)` returns nullish          |          LOW | `{ key, ts }`              |
| `expire`     | TTL appears expired via `cache.info(k)` |          LOW | `{ key, age, ttl }`        |
| `set`        | `cache.set(k,v)` new key                |         HIGH | `{ key, value, prev }`     |
| `update`     | `cache.set(k,v)` existing key           |       NORMAL | `{ key, value, prev }`     |
| `evict`      | `cache.del(k)` existed                  |         HIGH | `{ key, prev }`            |
| `invalidate` | `cache.invalidate(matcher)`             |         HIGH | `{ matcher }`              |
| `clear`      | `cache.clear()`                         |         HIGH | `{}`                       |
| `revalidate` | SWR cycle begins                        |         HIGH | `{ key }`                  |
| `refresh`    | SWR fetch succeeded + wrote             |       NORMAL | `{ key, value }`           |
| `persist`    | localStorage snapshot wrote             |       NORMAL | `{ size }`                 |
| `error`      | internal failures                       |         HIGH | `{ where, error, ... }`    |

### **Important semantic detail: nullish values**

The code treats **only non-nullish** values as hits:

* `v != null` is considered present
* `null` / `undefined` are considered misses

> **✅ Confirmed:** If your cache intentionally stores `null`, the observer will treat reads as `miss` + may attempt TTL checks.

## **6.2 Plugin Bus Hooks**

Internally, the bus calls these plugin methods (if present):

* `onEvent({ ev, payload })`
* `onMetric({ counts, ev, dt })`
* `onError(error)`

Plugins are invoked safely:

* exceptions are swallowed
* a plugin may return `false` to short-circuit a bus call (legacy behavior)

> **Tip:** This bus is intentionally tiny so you can build lightweight devtools (loggers, overlays, profilers) without wrapping cache methods yourself.

---

# **7. Key Signals vs Pattern Observers**

This module exposes two distinct “reactive projections” of cache state.

## **7.1 Key Signals (Exact-Key Reactivity)**

For each exact key `"user:123"`, the observer can create a signal:

* stored in `keySignals`
* initialized with `cache.get(key)`
* updated on `cache.set(key, value)`
* set to `undefined` on `cache.del(key)` (if that key existed)

This is the **most precise** and **lowest overhead** reactive path.

### Mental model

* Exact-key observation scales with **number of keys you actually observe**
* Not with total cache size

## **7.2 Pattern Observers (Group Reactivity)**

Pattern observers produce a **signal holding an object map**:

```js
{
  "user:1": {...},
  "user:2": {...}
}
```

Internally:

* `mkPatternObserver(match, lane)` creates `out = signal(Object.create(null))`
* It performs an **initial fill scan** (time-sliced)
* It updates incrementally on:

  * `cache.set(k, v)` if `match(k, v)` is true
  * `cache.del(k)` removes from the object output if present

> **✅ Confirmed:** Initial fill enumerates keys using `cache._raw.keys()` if available; otherwise it falls back to `seenKeys`.

### Practical implication

If your cache **does not expose `_raw.keys()`** and your app has pre-existing cache content that never goes through `cache.set()` after observing begins, pattern observers may not see those entries.

That’s not a bug—it’s the only safe option without an enumeration API.

---

# **8. Matchers: Glob, Prefix, Predicate, Tag**

When you “observe many keys,” you’re really defining a **matcher function**.

## **8.1 Glob Matchers (`"user:*"`)**

If the matcher string contains `*`, it becomes a RegExp:

* only supports `*` wildcard
* escapes regex special characters
* anchors `^...$`

Example glob:

* `"user:*"` matches `"user:1"`, `"user:abc"`, etc.

## **8.2 Prefix Matchers (`"user:"`)**

If the matcher string does **not** contain `*`, and ends with `":"`, it matches by `startsWith(prefix)`.

Example prefix:

* `"user:"` matches `"user:1"`, `"user:2"`

> **Note (implementation detail):** There is also a `endsWith("*")` prefix branch in the code, but strings containing `*` are already handled by glob matching earlier—so prefix matching is effectively the `":"`-suffix form in real usage.

## **8.3 Predicate Matchers (Function)**

Two separate predicate shapes exist in this module:

* `observe(fn)` expects `fn({ key, value })` (object argument)
* `revalidate(fn)` expects `fn(key)` (string argument)

> **✅ Confirmed:** These are intentionally different shapes in the code today. Don’t assume you can reuse the same predicate function for both without adapting it.

## **8.4 Tag Matchers (`{ tag: "..." }`)**

Tag matching is not magic. It depends on `tagIndex`.

The tag index is built only when values are set that look like:

```js
{ __tags: ["users", "active"] }
```

---

# **9. Tag Indexing: Powerful, But Know the Rules**

Tags are an optional convention:

* a value may include `.__tags` as an array
* on `cache.set(k, v)`, keys are added to the tag sets

### **Two important (and easy to miss) properties**

1. **Tags are additive on update**

   * The code adds new tag memberships…
   * …but does **not remove old memberships** if a key’s tags change over time.

2. **Tag deps are snapshotted in `select()`**

   * When you pass `{ tag: "x" }` in `deps`, it expands to the keys currently in that tag set.
   * If future writes add more keys to that tag, the original `select()` does not automatically discover them.

> **✅ Confirmed:** This is exactly what the code does today. If you need dynamic “tag membership changes drive recomputation,” you’ll want either:
>
> * a pattern observer on the tag and derive from that, or
> * a manual dependency strategy (documented later in Recipes).

---

# **10. SWR Revalidation: “Singleflight + Time-Sliced Launch”**

If you provide `opts.fetcher`, the observer can run SWR-style refreshes.

Internally:

* a matcher expands to a key list
* each key is scheduled through `timeSlice(...)` so large refreshes don’t lock the main thread
* `inFlight` prevents duplicate fetches for the same key

### **What the fetcher receives**

The fetcher is called as:

```js
await fetcher(key, prev, meta, abortSignal)
```

Where:

* `key` is the string key
* `prev` is `cache.get(key)` at the start of revalidation
* `meta` is `{ age: orig.info(key) || null }` if `cache.info` exists, else `{ age: null }`
* `abortSignal` is `AbortController.signal` if available

> **✅ Confirmed:** The `meta` object uses the property name `age`, but the value is actually the full result of `cache.info(key)` (or `null`). Treat it as “info” unless your cache’s `info()` literally returns an age scalar.

### **Critical behavioral detail: revalidate does not await completion**

The code starts each fetch in an async IIFE and stores its promise in `inFlight`, but the outer `revalidate()` primarily time-slices the *launch*.

> **✅ Confirmed:** `revalidate()` resolves after it has *scheduled/started* refresh work (subject to timeout), not after all keys have finished fetching.

If you need “wait until everything finished,” you must rely on:

* `observer.on("refresh", ...)` counting completions, or
* external coordination (recipes later).

---

# **11. Cross-Tab Coordination: BroadcastChannel + localStorage Fallback**

If enabled, cross-tab sends messages with this shape:

```js
{
  scope: "rnr-cache",
  from: "<random instance id>",
  kind: "invalidate" | "revalidate",
  matcher: <whatever you passed>
}
```

Two key safety behaviors exist:

1. **Scope filtering**

   * only messages with `scope === "rnr-cache"` are handled

2. **Self-broadcast ignore**

   * if `msg.from === INSTANCE_ID`, it is ignored

> **✅ Confirmed:** This prevents infinite “I broadcast → I receive → I broadcast…” loops.

### Transport differences

* **BroadcastChannel**: supports `invalidate` and `revalidate`
* **Storage event fallback**: handles only `invalidate` messages

> **Warning:** Only broadcast **serializable matchers** (strings, `{tag:"x"}`).
>
> Broadcasting functions (predicates) will fail in practice:
>
> * BroadcastChannel uses structured clone
> * localStorage uses JSON serialization
>
> The module wraps broadcast operations in `try { ... } catch {}`, so failures may be silent.

---

# **12. Persistence: localStorage Snapshot Writer (Not a Full Persistence System)**

When `persist` is enabled:

* the observer can write a snapshot of `cache._raw` (only if it is a `Map`)
* it serializes via `stableStringify`
* it stores under `persistCfg.key` (default `"rnr-cache"`)

**Important constraint:**

> **✅ Confirmed:** In the current implementation, persistence is scheduled from the SWR refresh path (`revalidate()` → after `refresh`), not from ordinary `cache.set()` calls.

So persistence currently behaves like:

* “persist refreshed data” (after fetcher-driven updates)

…not:

* “persist everything on every set”.

This is a design detail you should know before relying on it for offline-first.

---

# **13. Chapter Summary (The Mental Model You Should Keep)**

If you remember nothing else, remember this:

* **The observer mutates your cache methods** to emit events and keep signals in sync.
* **Key signals are precise** (best for UI components).
* **Pattern observers are cooperative scans + incremental updates** (best for dashboards, devtools, grouped views).
* **Everything is scheduled through lanes + budgets** so your app stays responsive.
* Optional features (cross-tab, persist, SWR revalidate) are powerful—but each has **constraints** you must design around.

---

Reply: **“Begin Chapter 4”** to continue.

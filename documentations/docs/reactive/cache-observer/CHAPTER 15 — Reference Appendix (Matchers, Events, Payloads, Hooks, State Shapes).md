# **RawNode Reactive — cache-observer.js Documentation**

## **CHAPTER 15 — Reference Appendix (Matchers, Events, Payloads, Hooks, State Shapes)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Appendix**

This chapter is a **compact reference layer** for `resources/assets/js/reactive/libs/cache-observer.js`.

It collects the “hard facts” that tend to get forgotten during day-to-day usage:

* **Matcher shapes** (what you can pass to `observe()`, `invalidate()`, `revalidate()`)
* **Event names** and **payload schemas**
* **Lane priorities** (high/normal/low) and **coalescing behavior**
* **Plugin hook contracts** (`onEvent`, `onMetric`, `onError`)
* **Metrics snapshot structure** (and what it actually measures)
* **Internal state snapshots** (what exists internally, what is exposed, what is best-effort)
* **Behavior flags** with reliability status:

  * `✅ Confirmed` (directly guaranteed by code)
  * `⚠️ Needs verification` (code implies it, but runtime assumptions may vary)
  * `🧪 Experimental / optional` (exists, but lightly integrated or environment-dependent)

---

# **2. Glossary**

### **Cache Observer**

A wrapper built by:

```js
const observer = createCacheObserver(cache, opts);
```

It **instruments** `cache.get/set/del/clear/invalidate` non-destructively (by replacing methods with wrappers) and exposes a reactive observation API.

### **Exact-key signal**

A per-key reactive signal stored in an internal `Map<string, signal>` called `keySignals`.

* Created lazily on first `observe("exact:key")`, `watch("exact:key")`, `select(...deps include key...)`, or when `cache.set(key)` is called.
* Updated on `cache.set(key)` and (best-effort) on `cache.get(key)`.

### **Pattern observer**

An observer created by:

* glob matcher (`"user:*"`)
* prefix matcher (`"user:"`)
* `{ tag: "..." }`
* predicate function

It produces a **signal of an object**:

```js
Signal<Record<string, any>>
```

Where the object contains the **current matching key/value pairs** that have been “discovered”.

### **Tag index**

An internal `Map<tag, Set<key>>` called `tagIndex`.

* Populated **only when values are set** and contain `value.__tags` as an array.
* Used by `{ tag: "..." }` matchers for `observe`, `invalidate`, `revalidate`.

### **Lanes**

The observer schedules work into three lanes:

| Lane     | Priority | Intended Use                                    |
| -------- | -------- | ----------------------------------------------- |
| `high`   | highest  | structural changes, evictions, invalidations    |
| `normal` | default  | updates, refreshes, most handlers               |
| `low`    | lowest   | hits/misses/expiry telemetry, coalesced signals |

### **Low-lane coalescing**

Low-lane tasks *may* be coalesced (“last write wins”) if the scheduled function has a string id:

```js
fn.__id = "some:stable:key";
```

This is used internally for:

* `hit:<cacheKey>`
* `pat:<cacheKey>` (pattern observer updates in low lane)
* `watch:<cacheKey>` (watch callbacks in low lane)

---

# **3. Matcher Reference**

The observer supports multiple “matcher” shapes. **Important:** different APIs interpret matchers slightly differently.

## **3.1 `observe(keyOrMatcher, opts?)` matcher shapes**

### ✅ Confirmed supported forms

#### **A) Exact key**

```js
observer.observe("user:42");
```

* Produces: `{ value: Signal<any>, stop() }`
* The signal is **the single value** for that key.

#### **B) Glob**

```js
observer.observe("user:*");
observer.observe("cart:*:items");
```

* `*` is treated as wildcard (minimal glob → regex).
* Produces: `{ value: Signal<Record<string, any>>, stop() }`

#### **C) Prefix**

```js
observer.observe("user:");
```

* Ends-with-`:` is treated as prefix match.
* Produces: object signal as above.

> Note
> `observe("user:*")` is implemented as a glob (regex). `observe("user:")` is implemented as a prefix (`startsWith`) matcher.

#### **D) Tag**

```js
observer.observe({ tag: "session" });
```

Matches keys recorded under a tag via value metadata:

```js
cache.set("session:123", { token: "abc", __tags: ["session"] });
```

#### **E) Predicate**

```js
observer.observe(({ key, value }) => key.startsWith("user:") && value?.active === true);
```

Predicate receives **an object** `{ key, value }`.

---

## **3.2 `invalidate(keyOrMatcher, opts?)` matcher shapes**

`observer.invalidate(...)` delegates to the **instrumented** `cache.invalidate(...)`.

### ✅ Confirmed supported forms

#### **A) String (glob-style)**

```js
observer.invalidate("user:*");
```

**Important behavior difference from `observe()`:**

* In `cache.invalidate`, **all strings are treated as glob patterns**, even if no `*` is present.

So:

```js
observer.invalidate("user:"); // matches ONLY the literal key "user:" (unless your cache.invalidate does something else)
```

If you want prefix invalidation, use:

```js
observer.invalidate("user:*");              // glob prefix
// or
observer.invalidate((k) => k.startsWith("user:")); // predicate
```

#### **B) Predicate**

```js
observer.invalidate((key) => key.startsWith("user:"));
```

Predicate receives **the key string** only.

#### **C) Tag**

```js
observer.invalidate({ tag: "session" });
```

Relies on `tagIndex`, which only knows about keys that were `set()` with `__tags`.

#### **D) Null / undefined**

```js
observer.invalidate(null); // interpreted as "invalidate everything" by wrapper logic
```

(Exact semantics depend on underlying cache, but the wrapper’s target matcher treats nullish as “true for all keys” when it runs fallback deletion.)

---

## **3.3 `revalidate(keyOrMatcher, opts?)` matcher shapes**

Revalidation runs only if you provided a `fetcher`:

```js
createCacheObserver(cache, {
  fetcher: async (key, prev, meta, signal) => { ... }
});
```

### ✅ Confirmed supported forms

* **String (glob-style)** → keys matching a generated regex
* **`{ tag }`** → keys in `tagIndex.get(tag)`
* **Predicate `(key) => boolean`** → receives key string only
* **Exact key** (anything else coerces to string and treated as exact key)

> Tip
> If you want `revalidate()` to cover keys in a cache implementation that **does not expose iterable keys** (`cache._raw.keys()`), you must ensure those keys were “seen” by the observer (typically by setting them via `cache.set()` after observer installation).

---

# **4. Event Reference**

Events are emitted through the internal bus via `onEvent({ ev, payload })`.

User-facing helper APIs (`on`, `misses`) filter these and pass only the **payload** to your handler.

## **4.1 Event names (complete list in this module)**

| Event        | When it fires                                                     | Default lane | Notes                                             |
| ------------ | ----------------------------------------------------------------- | ------------ | ------------------------------------------------- |
| `hit`        | `cache.get(key)` returns non-nullish value                        | `low`        | only if `emitHits: true`; coalesced by key        |
| `miss`       | `cache.get(key)` returns `null/undefined`                         | `low`        | always emitted                                    |
| `expire`     | `cache.get(key)` misses and `cache.info(key)` reports TTL expired | `low`        | TTL-aware only if `info()` exists                 |
| `set`        | `cache.set(key, value)` when key didn’t previously exist          | `high`       | “existence” is best-effort if `cache.has` missing |
| `update`     | `cache.set(key, value)` when key previously existed               | `normal`     | includes `prev` from observer’s lastValue map     |
| `evict`      | `cache.del(key)` removed an existing entry                        | `high`       | includes `prev` from observer’s lastValue map     |
| `invalidate` | `cache.invalidate(matcher)` called                                | `high`       | payload includes `{ matcher }`                    |
| `clear`      | `cache.clear()` called                                            | `high`       | also bumps internal `version`                     |
| `persist`    | persistence dump written to localStorage                          | `normal`     | only if persistence is enabled *and* runs         |
| `revalidate` | each key revalidation begins                                      | `high`       | emitted per key                                   |
| `refresh`    | fetcher returned and cache was updated                            | `normal`     | emitted per key                                   |
| `error`      | observer catches an error in watch/revalidate/persist flows       | `high`       | payload includes `{ where, error, key? }`         |

---

## **4.2 Payload schemas**

### `hit`

```js
{ key: string, value: any }
```

### `miss`

```js
{ key: string, ts: number } // ts from Date.now()
```

### `expire`

```js
{ key: string, age: number, ttl: number }
```

### `set` / `update`

```js
{ key: string, value: any, prev: any }
```

> Note
> `prev` is sourced from the observer’s `lastValue` map (best-effort), not necessarily from `cache.get()`.

### `evict`

```js
{ key: string, prev: any }
```

### `invalidate`

```js
{ matcher: any } // whatever you passed in
```

### `clear`

```js
{}
```

### `persist`

```js
{ size: number } // number of dumped keys
```

### `revalidate`

```js
{ key: string }
```

### `refresh`

```js
{ key: string, value: any }
```

### `error`

```js
{ where: "persist"|"watch"|"revalidate", error: string, key?: string }
```

---

# **5. Plugin Hook Reference**

Plugins are registered via:

```js
observer.use(plugin);
```

or through the returned `bus`:

```js
observer.bus.use(plugin);
```

## **5.1 Supported hook names**

### ✅ Confirmed hooks (called by this module)

| Hook       | Signature                      | When it runs                           | Can it cancel others?                                       |
| ---------- | ------------------------------ | -------------------------------------- | ----------------------------------------------------------- |
| `onEvent`  | `({ ev, payload }) => void`    | every emitted event                    | yes: return `false` stops later plugins (internal bus only) |
| `onMetric` | `({ counts, ev, dt }) => void` | after event metrics update             | yes: return `false` stops later plugins                     |
| `onError`  | `(error) => void`              | when a queued task throws during drain | yes: return `false` stops later plugins                     |

> Warning
> Returning `false` from a plugin hook **only stops propagation to later plugins**.
> It does **not** prevent the observer from updating signals, emitting metrics, or continuing its drain loop.

---

## **5.2 Minimal plugin example (copy/paste)**

```js
import { createCacheObserver } from "./cache-observer.js";

const raw = new Map();
const cache = {
  _raw: raw,
  get: (k) => raw.get(k),
  set: (k, v) => (raw.set(k, v), v),
  del: (k) => raw.delete(k),
  has: (k) => raw.has(k),
  clear: () => raw.clear(),
};

const observer = createCacheObserver(cache);

observer.use({
  onEvent({ ev, payload }) {
    console.log("[cache event]", ev, payload);
  },
  onMetric({ counts, ev, dt }) {
    // dt is end-to-end delay/latency measurement (see §6.2)
    if (dt > 16) console.warn("Slow event:", ev, dt, "ms");
  },
  onError(err) {
    console.error("Observer drain task error:", err);
  },
});

cache.set("user:1", { name: "Ava" });
cache.get("user:1");
cache.get("missing:key");
```

---

# **6. Metrics Reference**

The observer exposes:

```js
observer.metrics()
```

## **6.1 `metrics()` return shape**

```js
{
  counts: Record<string, number>,
  hist: Record<string, number[]>,
  listeners: number,
  size: number,
  last: { event: string|null, key: any, dt: number }
}
```

### ✅ Confirmed details

* `counts[event]` increments per emitted event.

* `listeners` is an internal counter that increments/decrements with:

  * `on() / off()`
  * `observe().stop()`
  * `watch() / off()`
  * pattern observer creation/stop

* `size` is:

  * `cache._raw.size` if available
  * otherwise `seenKeys.size`

### ⚠️ Needs verification (minor)

* `last.key` exists in the object shape, but **this module does not set it** in the current implementation. Treat it as **reserved** (likely always `null`/unchanged).

---

## **6.2 What `dt` measures (important!)**

`dt` in metrics is **not just handler execution time**.

It’s measured from when `emit()` is called until the scheduled event task runs, meaning it includes:

* time spent waiting in the queue (lane delay)
* cooperative yields (`microtask`, `raf`, `idle`)
* plugin hook execution time
* metrics bookkeeping overhead

So `dt` is best interpreted as:

> **end-to-end event latency observed by the cache observer’s scheduler**

This is excellent for:

* detecting overload
* confirming whether low-priority telemetry is starving
* debugging long-tasks caused by plugin hooks

---

## **6.3 Histogram buckets**

Histograms use fixed bucket thresholds (ms):

```js
[0.1, 0.25, 0.5, 1, 2, 4, 8, 16, 33, 50, 100]
```

Events are placed into the first bucket whose threshold is >= `dt`.

> Note
> There is effectively an **overflow bucket** when `dt` exceeds the largest threshold.
> That means some `hist[event]` arrays may end up being **length 12** (or more) over time.

---

# **7. Internal State Shape Snapshots**

This module maintains several internal structures. You don’t access these directly (except the exposed `bus`), but understanding them helps debugging and performance tuning.

## **7.1 Key signals**

```js
Map<string, Signal<any>> keySignals
```

* Grows as new keys are observed/selected/watched/set.
* **Not cleared** on `cache.clear()` (values are set to `undefined`, but the signal objects remain).

## **7.2 Pattern observers**

```js
Set<{
  kind: "predicate" | "glob" | "prefix" | "tag", // code stores "predicate" even for glob/prefix/tag
  match: (key, value) => boolean,
  sig: Signal<Record<string, any>>,
  lane: 0|1|2
}>
```

* Each observer holds an output signal containing a snapshot `{ [key]: value }`.
* Initial population scans:

  * `Array.from(cache._raw.keys())` if available
  * else `Array.from(seenKeys)`

## **7.3 Tag index**

```js
Map<string, Set<string>> tagIndex
```

Built from values containing:

```js
{ __tags: ["tagA", "tagB"] }
```

## **7.4 Singleflight map (revalidate)**

```js
Map<string, { p: Promise<any>, ac: AbortController|null }> inFlight
```

* Prevents duplicate fetches per key during `revalidate()`.
* AbortController is created and passed to your fetcher, but:

### 🧪 Experimental / optional

The current module **does not abort** in-flight requests automatically (no abort on `clear`, `invalidate`, etc.). Treat the `signal` as an **optional integration hook** for future cancellation strategies.

---

# **8. Reliability & “Needs Verification” Checklist**

This is the “truth table” of behaviors that can surprise you.

| Topic                                                 | Status                     | What’s true in code                                                                                                           |
| ----------------------------------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `hit` emission                                        | ✅ Confirmed                | only if `emitHits: true`; low lane; coalesced by key                                                                          |
| `miss` emission                                       | ✅ Confirmed                | always emitted on nullish miss                                                                                                |
| TTL-aware `expire` event                              | ✅ Confirmed                | only if `cache.info()` exists and reports `{ ttl, age }`                                                                      |
| Prefix observing via `"prefix:"`                      | ✅ Confirmed                | only in `observe()` (string ending with `:`)                                                                                  |
| Prefix invalidation via `"prefix:"`                   | ✅ Confirmed                | **not** automatic; `invalidate("prefix:")` matches literal key; use `"prefix:*"` or predicate                                 |
| localStorage cross-tab fallback                       | ✅ Confirmed                | listens to `storage` on `__rnr_cache_msg`                                                                                     |
| BroadcastChannel cross-tab                            | ✅ Confirmed                | supports `invalidate` and `revalidate` messages                                                                               |
| localStorage fallback for `revalidate`                | 🧪 Experimental / optional | storage listener currently calls `cache.invalidate(m.matcher)` regardless of `kind`                                           |
| Persistence on normal `cache.set()`                   | 🧪 Experimental / optional | persistence functions exist, but scheduling is primarily triggered from `revalidate()` refresh flow in current implementation |
| `watch()` implementation relies on `signal.subscribe` | ⚠️ Needs verification      | this module calls `s.subscribe(...)`; ensure your signal implementation provides it (or patch/bridge accordingly)             |

> Warning
> If your `signal()` implementation does **not** provide `sig.subscribe(fn)`, `watch()` will throw at runtime.
> This module assumes such a method exists.

---

# **9. Summary**

You now have a single-page reference for:

* matcher shapes and their subtle differences across APIs
* the complete event vocabulary and payload schemas
* lane priorities and low-lane coalescing behavior
* plugin hook contracts and what they can/can’t do
* what metrics represent (especially `dt`)
* internal state structures that affect memory/perf
* the few “watch-outs” worth verifying in your environment

---

Reply: **“Begin Chapter 16”** to continue.

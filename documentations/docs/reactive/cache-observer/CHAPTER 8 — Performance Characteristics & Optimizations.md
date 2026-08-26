# **RawNode Reactive — `cache-observer.js` Documentation**

## **CHAPTER 8 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Performance Model (What Makes `cache-observer` Fast by Default)**

`cache-observer.js` is designed around one core constraint:

### **Cache access can be extremely frequent — but the UI must remain responsive.**

To achieve this, the observer uses a **cooperative scheduler** with:

* **Time-sliced draining** (work is chunked under a budget, then yields)
* **Priority lanes** (high / normal / low)
* **Low-lane coalescing** (duplicate “spammy” events collapse to last-write-wins)
* **Non-blocking scans** for pattern observers (glob/prefix/predicate/tag)

This means you can safely:

* observe *many* keys
* emit telemetry (hits/misses)
* revalidate stale data in the background
  …without turning your app into a “long task generator”.

> Tip
> If you’re coming from frameworks where “observing cache” means “fire a callback synchronously on every write,” this module is fundamentally different: **it buffers and schedules**.

---

# **2. Hot Paths & Complexity Table (Real-World Big‑O)**

The observer wraps a cache’s `get/set/del/invalidate/clear` and keeps additional indices and signals.

Below is a practical complexity map (where `N` = number of keys, `P` = number of pattern observers, `T` = number of tags stored in the tag index).

| Operation                                 | Typical frequency |                      Cost (dominant) | Why                                                                   |
| ----------------------------------------- | ----------------: | -----------------------------------: | --------------------------------------------------------------------- |
| `cache.get(key)`                          |         very high | **O(1)** + (optional) low-lane event | It may emit `hit/miss/expire` and update a key signal if it exists    |
| `cache.set(key, value)`                   |              high |                             **O(P)** | Each `set()` checks and updates all pattern observers                 |
| `cache.del(key)`                          |            medium |                         **O(P + T)** | It updates pattern observer outputs and removes key from all tag sets |
| `cache.invalidate(matcher)`               |        low/medium |    **O(N)** (if fallback loops keys) | Invalidating by predicate/glob/tag may scan all keys                  |
| `observe(glob/prefix/predicate/tag)` init |               low |               **O(N)** (time-sliced) | Initial fill scans known keys cooperatively                           |
| `select(selector, deps)`                  |            medium |           **O(#deps)** per recompute | Recompute is scheduled when deps change                               |
| `select(..., { structural:true })`        |            medium |            **Potentially expensive** | Uses stable stringify comparisons (deep-ish)                          |
| `persistNow()` (if enabled)               |        low/medium |                             **O(N)** | Dumps `_raw` and writes JSON to `localStorage`                        |
| `revalidate(matcher)`                     |        low/medium |        **O(K)** scheduling + network | Schedules singleflight fetches; network dominates                     |

> Note
> Pattern observers are the main scaling factor in `set()` and `del()`. If you register many glob/prefix/tag observers, writes will spend more time fanning out updates.

---

# **3. Scheduler Internals (Budget, Lanes, Coalescing)**

## **3.1 Budgeted draining**

Internally, `cache-observer` drains queued work under a time budget:

* It runs tasks until **`budgetMs`** is exceeded
* If work remains, it **yields once** (microtask/RAF/idle) and continues
* It drains **fairly**: `high → normal → low`

This is what prevents UI hitches when many cache events happen back-to-back. 

## **3.2 Priority lanes**

The module maintains **three lanes**:

* `high` (lane `0`) — structural / important events (`set` of new keys, `evict`, `invalidate`, `clear`, errors)
* `normal` (lane `1`) — typical updates
* `low` (lane `2`) — very frequent noise events (`hit`, low-priority watchers, low-priority pattern updates)

Lane selection is exposed in most public APIs via `{ lane: "high"|"normal"|"low" }`. 

## **3.3 Low-lane coalescing (last-write-wins)**

Low lane has a special optimization:

* If a task function has a `.__id` string, the observer stores it in a map (`coalesceLow`)
* If another task with the same `.__id` is queued before drain, it **replaces** the previous one
  → only the *latest* executes

This is extremely effective for things like:

* “hit” events on repeated reads of the same key
* rapid `watch()` updates to the same key
* pattern observers that reassign the same key repeatedly

Coalescing is merged into the low lane queue just before draining. 

> Tip
> If you expect *very* high-frequency updates, prefer `lane:"low"` so you benefit from coalescing behavior.

---

# **4. Tuning Knobs That Actually Matter**

## **4.1 `schedule` and `budgetMs` (global policy alignment)**

When you create the observer, it computes:

* `schedule` default: shared helpers policy mode (or `"microtask"`)
* `budgetMs` default: helpers policy slice size (or `7`)
* then clamps budget to **1–50ms**
* then **writes back** to helpers policy so the rest of the stack stays aligned 

That means:

* **Changing cache-observer scheduling can impact other modules** that share helpers policy (router/directives/etc).
* A “too high” budget increases throughput but can risk longer main-thread tasks.
* A “too low” budget yields more often (smooth UI), but takes longer to finish draining.

### Practical guidance

* **Dashboards / admin apps:** `schedule:"raf"`, `budgetMs: 8–12`
* **Data streaming / realtime:** `schedule:"microtask"`, `budgetMs: 4–8`
* **Heavy DOM apps (avoid jank):** `schedule:"idle"`, `budgetMs: 6–12`

```js
import { createCacheObserver } from "./cache-observer.js";

const observer = createCacheObserver(cache, {
  schedule: "raf",
  budgetMs: 10,
});
```

> Warning
> If you tune scheduling here, you are effectively tuning the cooperative policy for any other module that reads helpers policy (because the observer sets it globally). 

## **4.2 Disable hit emission unless you *really* need it**

`emitHits: true` can produce a lot of low-lane work on read-heavy paths.

For production UI, you typically want:

* `emitHits: false`
* keep `misses()` (miss telemetry) if you use it for diagnostics

```js
const observer = createCacheObserver(cache, {
  emitHits: false,
});
```

---

# **5. Pattern Observers: Powerful, But They’re Your Main Scaling Lever**

Pattern observers (`observe("user:*")`, `observe("user:")`, predicate, `{ tag }`) are implemented as:

* a signal containing an **object map** `{ [key]: value }`
* updated on every matching `set()` and `del()`
* initially filled by scanning known keys under the cooperative budget 

### Performance implications

* Every `set()` loops over **all** pattern observers to check whether the key matches.
* Each match may allocate a **new object** via `Object.assign({}, cur, { [k]: v })`.
* That’s great for immutability and predictable signal updates, but allocations add up.

### Optimization rules

1. Prefer **prefix observers** over glob observers when possible:

   * ✅ `"user:"` (prefix check)
   * ⚠️ `"user:*"` (RegExp match)
2. Avoid registering many overlapping patterns if you don’t need them.
3. Use `lane:"low"` for high-frequency patterns:

   * they’ll coalesce and drain smoothly

```js
const users = observer.observe("user:", { lane: "low" }).value;
```

> Tip
> If you need “all keys by category,” tags can be cheaper than repeated glob/prefix patterns — but only if you keep tag sets under control (see §6). 

---

# **6. Tag Indexing: Great for Group Invalidations, But Watch the Shape**

The observer supports tags by reading `value.__tags` (array) on `set()` and indexing `tag → Set(keys)`.

### Performance benefits

* Fast “invalidate by tag” matching (membership check)
* Fast `observe({ tag })` matching

### Performance costs / gotchas

* On deletion, it removes the key from **every tag set** by iterating the whole tag index:

  * that’s `O(T)` per delete (where `T` is number of tags stored)
* Tag index is best for **moderate** numbers of tags and stable key/tag relationships.

> Warning
> If you generate unique tags dynamically (e.g., per request id), tag index growth can become a memory and cleanup cost. Prefer coarse tags (`"users"`, `"posts"`, `"session"`) rather than high-cardinality tags.

---

# **7. `select()` Performance: Keep It Targeted**

`select(selector, deps, opts)` is intended for derived reads without forcing you to build your own effect graph.

## **7.1 Always provide `deps` for high-frequency derived state**

When deps are provided:

* the observer attaches effects to each dependency signal
* when any dep changes, it schedules a recompute into the observer lane

When deps are *not* provided:

* it only recomputes on structural changes (`version()` changes), plus an initial run
  (this is intentionally lightweight, but it also means it is not “auto-tracking”).

### Best practice: explicit deps

```js
const total = observer.select(
  (get) => (get("cart:subtotal") || 0) + (get("cart:tax") || 0),
  ["cart:subtotal", "cart:tax"],
  { lane: "low" }
);
```

## **7.2 Avoid `structural:true` on large objects unless necessary**

With `{ structural:true }`, equality becomes stable-stringify-based comparison:

* deep-ish compare
* potentially expensive on large objects
* can become a hotspot if recomputed frequently

Prefer:

* selectors that return primitives
* custom `{ equals(a,b) }` tailored to your shape

```js
const profile = observer.select(
  (get) => get("user:42"),
  ["user:42"],
  {
    // safer + faster than structural stringify in hot paths:
    equals: (a, b) => a && b && a.updatedAt === b.updatedAt,
  }
);
```

> Tip
> If you want structural correctness but only for a subset, hash just that subset (e.g., `updatedAt`, `etag`, `version` fields) and compare those.

---

# **8. Persistence & Cross-Tab: Throughput vs Durability**

## **8.1 Persistence (`persist`) costs are proportional to cache size**

When persistence is enabled, `persistNow()`:

* requires `localStorage` support
* requires `cache._raw` to be a `Map`
* dumps all entries into a plain object and stores JSON (stable stringify)
* is throttled via a timer (`throttleMs`, default 250ms) 

This is correct and robust — but keep in mind:

* it’s **O(N)** per flush
* it allocates a full dump object
* it writes a potentially large string to storage

### Recommended persistence strategy

* Enable persistence only for **small-to-medium** caches
* Use a longer throttle in production (500–2000ms) unless you need strict durability

```js
const observer = createCacheObserver(cache, {
  persist: { key: "myapp-cache", throttleMs: 1000 },
});
```

> Warning
> `localStorage` writes are synchronous in most browsers. Even with throttling, a very large persisted cache can cause visible hitches. 

## **8.2 Cross-tab invalidation can amplify heavy operations**

With `crossTab`, invalidations and revalidations can be broadcast to other tabs.

Performance note:

* Broadcasting is cheap
* Receiving may trigger invalidation/revalidation work, which can be expensive if matchers are broad (`"*"` or wide globs)

Best practice:

* Broadcast **coarse invalidations** (`"user:*"`, `{ tag:"users" }`) intentionally
* Avoid broadcasting very broad matchers unless you *want* a full refresh

---

# **9. Practical Optimization Checklist (Copy/Paste Patterns)**

## **9.1 “Production defaults” preset**

```js
const observer = createCacheObserver(cache, {
  // Smooth UI under load:
  schedule: "raf",
  budgetMs: 8,

  // Avoid read-spam:
  emitHits: false,

  // Keep optional features off unless needed:
  persist: false,
  crossTab: false,

  // Keep plugin overhead low:
  plugins: [],
});
```

## **9.2 Put “chatty” subscriptions in low lane**

```js
observer.watch("presence:online", (next) => {
  // update badge, etc...
}, { lane: "low" });

observer.misses((info) => {
  console.warn("Cache miss:", info.key);
}, { lane: "low" });
```

## **9.3 Prefer prefix observers over globs**

```js
// Prefer:
const users = observer.observe("user:", { lane: "low" });

// Over:
const users2 = observer.observe("user:*", { lane: "low" });
```

## **9.4 Keep `select()` lightweight and explicit**

```js
const uiState = observer.select(
  (get) => ({
    loggedIn: !!get("session:userId"),
    theme: get("ui:theme") || "light",
  }),
  ["session:userId", "ui:theme"],
  {
    // Don’t stringify big objects in hot paths:
    equals: (a, b) => a.loggedIn === b.loggedIn && a.theme === b.theme,
    lane: "low",
  }
);
```

## **9.5 Use persistence conservatively**

```js
const observer = createCacheObserver(cache, {
  persist: { key: "rnr-cache", throttleMs: 1500 },
});
```

## **9.6 Avoid double-wrapping the same cache**

Create **one** observer per cache instance, then share it.

```js
// Good: singleton-ish
export const cacheObserver = createCacheObserver(cache);

// Bad: wrapping again (extra overhead, nested instrumentation)
export function makeObserver() {
  return createCacheObserver(cache);
}
```

> Warning
> `createCacheObserver()` replaces cache methods. Creating multiple observers on the same cache can stack wrappers and multiply overhead.

---

# **10. Summary**

In production, `cache-observer` performance is dominated by:

1. **Write fan-out** to pattern observers (`O(P)` per `set/del`)
2. **Storage persistence** (dump + stringify) when enabled (`O(N)`)
3. **Equality strategy** in `select()` (avoid deep stringify in hot paths)
4. **Scheduler choices** (budget and yield mode)

The module’s architecture is built to scale safely:

* cooperative draining under a strict time budget 
* fair lane scheduling and coalescing 
* time-sliced scans for pattern observers 
* persistence throttling to reduce write frequency 

---

Reply: “Begin Chapter 9” to continue.

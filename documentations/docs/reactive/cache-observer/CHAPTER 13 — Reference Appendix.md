# **RawNode Reactive — cache-observer.js Documentation**

## **CHAPTER 13 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Glossary (Module-Specific Terms)**

This appendix defines the vocabulary used throughout `cache-observer.js`, matching **what the code actually does**.

### **Observer**

A wrapper created by `createCacheObserver(cache, opts)` that:

* Instruments `cache.get/set/del/invalidate/clear` (and optionally `has/info`)
* Creates **reactive signals per key**
* Emits **events** (`hit`, `miss`, `set`, `update`, etc.)
* Supports **pattern observers** and **selectors**
* Runs work in a **cooperative scheduler** with time slicing (budgeted draining)

### **Key Signal**

A lazily-created `signal()` per **exact cache key** (stored in an internal `Map<string, Signal>`). It is updated when:

* `cache.set(key, value, ...)` is called (always updates)
* `cache.get(key)` is called and returns a non-nullish value (fast path updates if signal exists)

### **Pattern Observer**

A reactive “view” of multiple keys, created by:

* `observe("glob*")`
* `observe("prefix:")`
* `observe({ tag: "..." })`
* `observe(predicateFn)`

It returns a `{ value, stop }` pair where `value` is a signal holding an object like `{ [key]: value }`.

### **Tag Index**

A `Map<tag, Set<key>>` that is updated **only** when `cache.set()` receives values shaped like:

```js
{ __tags: ["tagA", "tagB"], ... }
```

> Warning
> The index is **add-only per key** (until `del()`/`clear()`), meaning updating a key with *different* tags will add new memberships but does not remove old ones.

### **Lane**

A priority bucket for queued work:

* `high` (0)
* `normal` (1)
* `low` (2)

Lanes are drained in a fair round-robin: **high → normal → low**, yielding according to the chosen schedule mode when the time budget is exceeded.

### **Budget**

A per-drain time slice in milliseconds (`budgetMs`) that prevents long tasks. Work yields using:

* microtask (default)
* `requestAnimationFrame` (`raf`)
* `requestIdleCallback` (`idle`, when available)

### **Coalescing**

Low-lane events can be “last-write-wins” **if** the queued function has a `.__id` field. The observer uses coalescing for:

* `hit:<key>`
* `watch:<key>`
* `pat:<key>`

### **SWR Revalidate**

“Stale-While-Revalidate” style refresh: `revalidate(matcher)` calls an optional `fetcher(key, prev, meta, signal)` and writes the fresh value back into the cache via `cache.set(key, next)`.

### **Singleflight**

Only one in-flight revalidation per key. If a key is already in-flight, it’s skipped until the next cycle.

---

# **2. Event Name Reference**

The observer emits events via its internal bus. Consumers receive them primarily through:

* `observer.on(eventName, handler, opts)`
* plugins via `bus.use(plugin)` (see §3)

## **2.1 Event Table**

|        Event | When It Fires                                                             | Payload Shape          |
| -----------: | ------------------------------------------------------------------------- | ---------------------- |
|        `hit` | `cache.get(key)` returned a **non-nullish** value and `emitHits === true` | `{ key, value }`       |
|       `miss` | `cache.get(key)` returned `null`/`undefined`                              | `{ key, ts }`          |
|     `expire` | `cache.get(key)` missed **and** `cache.info(key)` reports TTL exceeded    | `{ key, age, ttl }`    |
|        `set` | `cache.set(key, value, ...)` for a key that did **not** exist             | `{ key, value, prev }` |
|     `update` | `cache.set(key, value, ...)` for a key that **already existed**           | `{ key, value, prev }` |
|      `evict` | `cache.del(key)` deleted an existing key                                  | `{ key, prev }`        |
| `invalidate` | `cache.invalidate(matcher)` ran (even if matcher deletes nothing)         | `{ matcher }`          |
|      `clear` | `cache.clear()` ran                                                       | `{}`                   |
|    `persist` | persistence wrote to `localStorage` successfully                          | `{ size }`             |
| `revalidate` | a key entered revalidation (before calling `fetcher`)                     | `{ key }`              |
|    `refresh` | revalidation wrote a fresh value into the cache                           | `{ key, value }`       |
|      `error` | observer caught an operational error (persist/watch/revalidate)           | varies (see below)     |

## **2.2 Error Payload Shapes**

The module emits `error` events in these places:

### `persistNow()` failures

```js
{ where: "persist", error: "..." }
```

### `watch()` callback throws

```js
{ where: "watch", error: "..." }
```

### `revalidate()` fetcher throws

```js
{ where: "revalidate", key: "<key>", error: "..." }
```

> Note
> Separately from the `error` *event*, the scheduler also reports exceptions thrown inside queued tasks to the plugin hook `onError(err)` (see §3). That is a different channel.

---

# **3. Plugin Hook Reference (Observer Bus)**

The observer exposes:

* `observer.use(plugin)` (alias for `bus.use(plugin)`)
* `observer.bus` (the bus object)

Plugins are plain objects with optional functions. All hooks are:

* **best-effort** (errors swallowed)
* **non-fatal** (cannot crash the observer)
* **short-circuitable** internally (returning `false` stops further plugins for that hook call)

## **3.1 Bus API**

```js
const bus = createObserverBus();

const off = bus.use({
  onEvent(e) {},
  onMetric(m) {},
  onError(err) {},
});

off(); // uninstall
```

## **3.2 Hook Table**

| Hook       | Called When                          | Arguments              |
| ---------- | ------------------------------------ | ---------------------- |
| `onEvent`  | Any observer event is emitted        | `({ ev, payload })`    |
| `onMetric` | Metrics updated for an event         | `({ counts, ev, dt })` |
| `onError`  | A queued task throws during draining | `(err)`                |

### What `dt` means (important)

`dt` is **queue latency**, not handler runtime. It’s measured as time from `emit()` → when the scheduled emission task runs.

> Tip
> For profiling expensive plugin handlers, measure inside your own plugin hook (e.g. `performance.now()` before/after) rather than relying on `dt`.

---

# **4. Matcher Formats (How Keys Are Selected)**

Several APIs accept a “matcher”:

* `observe(matcher)`
* `invalidate(matcher)`
* `revalidate(matcher)`
* `cache.invalidate(arg)` (instrumented)

This section defines **exact matching behavior**.

## **4.1 Exact Key**

A string with no wildcard logic (and not ending with `:`) is treated as an exact key.

```js
observer.observe("user:42"); // exact key signal
```

## **4.2 Glob String**

Any string containing `*` is treated as a glob:

* `*` expands to `.*?`
* the match is anchored (`^...$`)
* regex specials are escaped before expansion

```js
observer.observe("user:*"); // glob match (regex-based)
```

## **4.3 Prefix String**

A string ending with `:` is treated as a prefix match:

```js
observer.observe("user:"); // prefix match via startsWith("user:")
```

> Note
> Although the code checks `endsWith("*")` in the prefix section, the glob check runs earlier (`includes("*")`). Practically, prefix optimization is reliably triggered by the trailing `:` form.

## **4.4 Tag Object**

An object `{ tag: string }` matches keys present in the internal `tagIndex`.

```js
observer.observe({ tag: "session" });
observer.invalidate({ tag: "session" });
observer.revalidate({ tag: "session" });
```

## **4.5 Predicate Function**

There are two predicate shapes depending on API:

### `observe(predicate)`

Receives `{ key, value }`:

```js
observer.observe(({ key, value }) => key.startsWith("user:") && value?.active);
```

### `cache.invalidate(fn)` / `observer.invalidate(fn)`

Receives **only the key** (because `invalidate` calls `target(k)`):

```js
observer.invalidate((key) => key.startsWith("user:"));
```

> Warning
> This mismatch is real: `observe()` passes an object, but `invalidate()` passes only the key if you supply a function matcher.

---

# **5. Lanes & Scheduling Reference**

## **5.1 Lane Names**

When you pass `{ lane: "high" | "normal" | "low" }` to:

* `on(event, handler, { lane })`
* `observe(matcher, { lane })`
* `select(selector, deps, { lane })`
* `watch(key, cb, { lane })`

…it maps to internal indices:

| Lane     | Index | Intended Use                                     |
| -------- | ----: | ------------------------------------------------ |
| `high`   |     0 | structural changes, evictions, invalidate bursts |
| `normal` |     1 | most app-level reactions                         |
| `low`    |     2 | telemetry-like events (hit/miss), soft observers |

## **5.2 Yield Modes**

Configured by `opts.schedule` (`"microtask" | "raf" | "idle"`). Yielding behavior:

* `"raf"` yields via `requestAnimationFrame` (if available)
* `"idle"` yields via `requestIdleCallback` with timeout 50ms (if available)
* otherwise yields via resolved microtasks

## **5.3 Budget Rules**

`opts.budgetMs` is clamped:

* minimum `1`
* maximum `50`

The drain loop yields when time spent in the current drain slice exceeds `budgetMs`.

---

# **6. Metrics Snapshot Shape**

The only official public metrics snapshot is returned by:

```js
const snap = observer.metrics();
```

Shape:

```ts
type MetricsSnapshot = {
  counts: Record<string, number>;  // by event name
  hist: Record<string, number[]>;  // buckets per event
  listeners: number;              // internal count of active observer listeners
  size: number;                   // cache size (prefers cache._raw.size)
  last: {
    event: string | null;
    key: any; // note: currently not assigned by code (stays null)
    dt: number; // queue latency for the last emitted event
  };
};
```

### Histogram buckets

Buckets are the fixed boundaries:

```js
[0.1, 0.25, 0.5, 1, 2, 4, 8, 16, 33, 50, 100]
```

Each event’s histogram is an array of counters aligned to that list.

> Note
> `last.key` exists in the structure but is never assigned by the observer code (it remains `null` unless changed in a future revision).

---

# **7. Cross-Tab Message Schema**

When `opts.crossTab` is enabled, the observer broadcasts messages shaped like:

```js
{
  scope: "rnr-cache",
  from: "<INSTANCE_ID>",
  kind: "invalidate" | "revalidate",
  matcher: any
}
```

Receiving logic:

* ignores messages where `scope !== "rnr-cache"`
* ignores messages where `from === INSTANCE_ID` (self-broadcast protection)
* applies:

  * `invalidate` → `cache.invalidate(matcher)`
  * `revalidate` → `revalidate(matcher)` (**BroadcastChannel only**)

> Warning
> The `localStorage` `"storage"` fallback path only triggers `invalidate`, not `revalidate`.

---

# **8. Persistence Dump Format**

When `opts.persist` is enabled and `localStorage` exists, the observer tries to persist **only if**:

* `cache._raw instanceof Map`

Dump behavior:

* iterates `cache._raw.entries()`
* for each entry `[k, rec]`:

  * if `rec && rec.v !== undefined`, stores `rec.v`
  * else stores `rec` as-is

Result is stored under:

* `persist.key` (default `"rnr-cache"`)
* as `stableStringify(dump)`

Example persisted value:

```js
{
  "user:1": { "id": 1, "name": "Ava" },
  "post:9": { "id": 9, "title": "Hello" }
}
```

> Note
> This module does **not** implement restore/loading from `localStorage`. Persistence is write-only here.

---

# **9. Internal Coalescing IDs**

These IDs are attached to queued functions (`fn.__id = ...`) so low-lane events coalesce:

| Category                            | ID Format     | Purpose                                       |
| ----------------------------------- | ------------- | --------------------------------------------- |
| hits                                | `hit:<key>`   | prevents hit floods for the same key          |
| watch callbacks (low lane)          | `watch:<key>` | last-write-wins watch delivery under pressure |
| pattern observer updates (low lane) | `pat:<key>`   | prevents pattern-update storms per key        |

If a queued function has no `.__id`, it is not coalesced.

---

# **10. Minimal Cache Interface Assumed by This Module**

At minimum, the observer requires:

```ts
type Cache = {
  get(key: string): any;
  set(key: string, value: any, ttl?: number, swr?: number): any;
};
```

Optional methods improve behavior:

```ts
type CacheOptional = {
  del?(key: string): any;
  has?(key: string): boolean;
  clear?(): void;
  invalidate?(matcher: any): void;
  info?(key: string): { ttl: number; age: number } | any;

  // Used for enumeration/persistence:
  _raw?: Map<any, any> | { keys?: () => Iterable<any>; clear?: () => void; delete?: (k:any)=>any; size?: number };
};
```

> Warning
> Enumeration-heavy features (`observe(glob/prefix/tag)` initial fill, `revalidate(glob/predicate)` scans, persistence) work best when `cache._raw` is a real `Map`.

---

# **11. Known Verification Flags (Code-Truth Notes)**

These are not “opinions”—they are places where the module’s behavior depends on external code not fully aligned in the provided dependencies.

## **11.1 `watch()` depends on `signal.subscribe()`**

✅ Confirmed in `cache-observer.js`: `watch()` calls:

```js
const off = s.subscribe((v) => { ... });
```

⚠️ Needs verification against your runtime: in the provided `reactivity.js` / `effect-shim.js`, signals expose `.set`, `.trigger`, and `.value`, but **do not define** `.subscribe()`.

What this implies:

* If your real deployed signal implementation **does** provide `.subscribe(cb) → off()`, `watch()` works as intended.
* If it does **not**, `watch()` will throw a `TypeError` at runtime.

> Tip
> If you want `watch()` guaranteed, consider aligning the signal implementation to include `.subscribe`, or update `watch()` to use the exported `subscribe(source, cb)` helper from `effect-shim.js`.

## **11.2 `cache.invalidate()` fallback can bypass per-key instrumentation**

✅ Confirmed in code: when the cache does not provide `invalidate()`, the observer’s `cache.invalidate()` implementation may call `orig.del(k)` if it exists.

That bypasses the observer-wrapped `cache.del()` logic for those deletions (signals/events/pattern cleanup), which can lead to stale observers.

---

# **12. Summary**

This appendix gives you a precise “lookup table” for:

* Terms (signals, lanes, coalescing, SWR)
* All event names + payload shapes
* Plugin hook signatures
* Matcher semantics (exact/glob/prefix/tag/predicate)
* Cross-tab and persistence schemas
* Known verification flags where runtime dependencies matter

---

Reply: **“Begin Chapter 14”** to continue.

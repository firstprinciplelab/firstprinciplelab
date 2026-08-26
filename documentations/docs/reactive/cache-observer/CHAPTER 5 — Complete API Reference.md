# **RawNode Reactive — cache-observer.js Documentation**

## **CHAPTER 5 — Complete API Reference**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Module Exports Overview**

`cache-observer.js` exports **two** public factories:

| Export                | Type       | Purpose                                                                                                                      | Stable?     |
| --------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------- |
| `createObserverBus`   | `function` | Creates a tiny, safe plugin bus (`use()` + `call()`) used internally by the cache observer (and reusable elsewhere).         | ✅ Confirmed |
| `createCacheObserver` | `function` | Instruments a cache (`get/set/del/...`) and exposes a reactive observer interface (signals, events, revalidation, batching). | ✅ Confirmed |

> **Note**
> This module is **side-effectful by design**: `createCacheObserver(cache)` **patches methods on the `cache` object you pass in** (e.g. overrides `cache.get`, `cache.set`, etc.). This is part of the API contract, not an implementation detail.

---

# **2. `createObserverBus()` — Plugin Bus Factory**

## **2.1 Signature**

```js
export function createObserverBus(): {
  use(plugin: object): () => void,
  call(name: string, ...args: any[]): boolean
}
```

## **2.2 Description**

Creates a **minimal plugin bus**:

* `use(plugin)` registers a plugin object into an internal `Set`.
* `call(name, ...args)` calls `plugin[name](...args)` for each registered plugin.
* Errors thrown by plugin hooks are **swallowed** (never propagate).
* If any hook returns `false`, `call(...)` returns `false` **early**.

### What “early `false`” means in practice

✅ Confirmed:

* `createObserverBus().call(...)` itself is veto-capable (returns `false` if a hook returns `false`).

⚠️ Important nuance:

* In `createCacheObserver`, `bus.call(...)` return values are **not used** to cancel behavior.
  So plugins cannot “prevent” cache updates/events inside this module (they can only observe/log/measure).

## **2.3 Parameters**

### `use(plugin)`

| Parameter | Type     | Required | Meaning                                             |
| --------- | -------- | -------: | --------------------------------------------------- |
| `plugin`  | `object` | optional | Any object. Only function-valued properties matter. |

Non-object values are ignored.

## **2.4 Return Values**

### `use(plugin) → () => void`

Returns an “uninstaller” function that removes the plugin from the bus.

### `call(name, ...args) → boolean`

* Returns `false` if some plugin hook returned `false`.
* Returns `true` otherwise (including when hooks throw, because errors are swallowed).

## **2.5 Examples**

### Example A — Basic bus usage

```js
import { createObserverBus } from "./cache-observer.js";

const bus = createObserverBus();

const stop = bus.use({
  onPing(msg) {
    console.log("ping:", msg);
  }
});

bus.call("onPing", "hello"); // logs: ping: hello
stop();
bus.call("onPing", "world"); // no-op
```

### Example B — Veto semantics (bus-level)

```js
import { createObserverBus } from "./cache-observer.js";

const bus = createObserverBus();

bus.use({
  onEvent(ev) {
    if (ev === "block-me") return false;
  }
});

console.log(bus.call("onEvent", "ok"));       // true
console.log(bus.call("onEvent", "block-me")); // false
```

---

# **3. `createCacheObserver(cache, userOpts?)` — Main Factory**

## **3.1 Signature**

```js
export function createCacheObserver(
  cache: { get: Function, set: Function, del?: Function, has?: Function, clear?: Function, invalidate?: Function, info?: Function, _raw?: any },
  userOpts?: CacheObserverOptions
): CacheObserver
```

## **3.2 Description**

Creates an observer that:

1. **Patches** `cache.get/set/del/invalidate/clear` to emit structured events (`hit`, `miss`, `set`, `update`, …).
2. Creates **signals per key** so reads can be reactive.
3. Supports **pattern observation** (glob/prefix/tag/predicate) producing a signal of `{ [key]: value }`.
4. Provides **derived selection** via `select(selector, deps, opts)` returning a signal.
5. Supports **stale-while-revalidate style refresh** via `revalidate(matcher)` if you provide a `fetcher`.
6. Aligns scheduling with the stack-wide scheduler policy via `helpers.js` (`setHelpersPolicy`/`getHelpersPolicy`).

✅ Confirmed behaviors are strictly based on the module source you provided.

---

## **3.3 Required Cache Contract**

### Minimal required shape (hard requirement)

| Member                              | Required | Meaning                                                   |
| ----------------------------------- | -------: | --------------------------------------------------------- |
| `cache.get(key)`                    |        ✅ | Returns cached value (or `undefined` / `null` if missing) |
| `cache.set(key, value, ttl?, swr?)` |        ✅ | Stores a value                                            |

If either is missing, `createCacheObserver` throws:

```js
throw new Error("[cache-observer] cache with get/set required");
```

### Optional members (used if present)

| Member                       | Used for                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------- |
| `cache.del(key)`             | Delete support; if absent, falls back to `cache._raw.delete(key)` when possible |
| `cache.has(key)`             | Distinguishing `"set"` vs `"update"`                                            |
| `cache.clear()`              | Clearing cache; else falls back to `cache._raw.clear()`                         |
| `cache.invalidate(matcher)`  | If present, the observer delegates to your original `invalidate` implementation |
| `cache.info(key)`            | TTL-aware “expire” detection on `get()` misses                                  |
| `cache._raw` (ideally `Map`) | Efficient scans for pattern observers / size metrics / persistence dump         |

> **Warning**
> This module treats `null` and `undefined` as “missing” values (`v != null` is the hit check).
> If you store `null` intentionally, reads will emit `"miss"` (and possibly `"expire"`), not `"hit"`.

---

# **4. `CacheObserverOptions` — Full Options Reference**

## **4.1 Options Table**

| Option     | Type                                                     |                                    Default | Meaning                                             | Notes                                                                  |
| ---------- | -------------------------------------------------------- | -----------------------------------------: | --------------------------------------------------- | ---------------------------------------------------------------------- |
| `schedule` | `"microtask"` | `"raf"` | `"idle"`                       | `getHelpersPolicy().mode` or `"microtask"` | How the observer yields while draining queued work. | ✅ Confirmed                                                            |
| `budgetMs` | `number`                                                 |        `getHelpersPolicy().sliceMs` or `7` | Time-slice budget per drain cycle.                  | Clamped to `1..50`. ✅ Confirmed                                        |
| `emitHits` | `boolean`                                                |                                     `true` | Emit `"hit"` events for successful `cache.get(k)`.  | `"miss"` events still emit regardless. ✅ Confirmed                     |
| `persist`  | `false \| true \| { key?: string, throttleMs?: number }` |                                    `false` | Persist cache snapshot to `localStorage`.           | **Only triggers from `revalidate()` path in this module.** ✅ Confirmed |
| `crossTab` | `false \| true \| { channel?: string }`                  |                                    `false` | Broadcast invalidations/revalidations across tabs.  | Uses `BroadcastChannel` or `storage` event fallback. ✅ Confirmed       |
| `fetcher`  | `null \| (key, prev, meta, signal) => Promise<any>`      |                                     `null` | Enables SWR-style `revalidate()`.                   | If not a function, `revalidate()` is a no-op. ✅ Confirmed              |
| `plugins`  | `Array<object>`                                          |                                       `[]` | Pre-installed plugins for bus hooks.                | Hooks documented in §9. ✅ Confirmed                                    |
| `debug`    | `boolean`                                                |                                    `false` | Reserved.                                           | Not used by current source. ✅ Confirmed (unused)                       |

## **4.2 Defaults Are Computed**

Defaults are derived from `helpers.js` policy if available:

* `schedule` defaults to `globalPol.mode`
* `budgetMs` defaults to `globalPol.sliceMs`

Then the observer *sets* global helper policy to match:

```js
setHelpersPolicy({ mode: POLICY.mode, sliceMs: POLICY.budgetMs })
```

> **Warning**
> `createCacheObserver()` is allowed to **mutate the shared scheduler policy** (`helpers.js`) so the rest of the stack (router/directives/bindings) and the cache observer cooperate under the same time-slicing mode.

---

# **5. `createCacheObserver()` Return Value**

## **5.1 `CacheObserver` API Table**

| Method / Field | Type                                        | Purpose                                                           | Stable? |
| -------------- | ------------------------------------------- | ----------------------------------------------------------------- | ------- |
| `on`           | `(eventName, handler, opts?) => () => void` | Subscribe to a named event (`"set"`, `"miss"`, `"hit"`, …).       | ✅       |
| `observe`      | `(keyOrMatcher, opts?) => { value, stop }`  | Observe a single key or a pattern/tag/predicate set.              | ✅       |
| `select`       | `(selector, deps?, opts?) => Signal`        | Compute derived reactive state from cache reads.                  | ✅       |
| `watch`        | `(key, cb, opts?) => () => void`            | Subscribe to per-key value changes (new/prev).                    | ✅       |
| `misses`       | `(cb, opts?) => () => void`                 | Convenience for `on("miss", ...)`.                                | ✅       |
| `metrics`      | `() => MetricsSnapshot`                     | Read counters/histograms/listeners/size.                          | ✅       |
| `flush`        | `() => Promise<void>`                       | Drain event queues until empty.                                   | ✅       |
| `pause`        | `() => void`                                | Stop enqueuing work (drops queued scheduling).                    | ✅       |
| `resume`       | `() => void`                                | Resume queue processing; triggers drain.                          | ✅       |
| `invalidate`   | `(matcher, opts?) => void`                  | Invalidate keys via `cache.invalidate(...)` + optional broadcast. | ✅       |
| `revalidate`   | `async (matcher, opts?) => Promise<void>`   | SWR refresh using `fetcher` + optional broadcast.                 | ✅       |
| `use`          | `(plugin) => () => void`                    | Install a bus plugin.                                             | ✅       |
| `bus`          | `{ use, call }`                             | Exposes the internal bus instance.                                | ✅       |

> **Note**
> “Signal” here means the signal primitive returned from `effect-shim.js`’s `signal(...)`.
> This module assumes signals support:
>
> * `sig()` to read
> * `sig.set(next)` to write
>   And (in `watch`) it also assumes a `.subscribe(cb)` method exists on signals. If that method comes from your underlying reactivity core, it must be present for `watch()` to function.

---

# **6. Events & Payloads**

## **6.1 Event Names (Emitted via `on()` / plugins)**

These events can be subscribed to via:

```js
observer.on("set", payload => { ... })
```

### Core cache events

| Event          | When it fires                                                        | Payload shape          |
| -------------- | -------------------------------------------------------------------- | ---------------------- |
| `"hit"`        | `cache.get(k)` returns non-nullish value and `emitHits === true`     | `{ key, value }`       |
| `"miss"`       | `cache.get(k)` returns `null`/`undefined`                            | `{ key, ts }`          |
| `"expire"`     | A miss occurs and `cache.info(k)` reports `ttl > 0` and `age >= ttl` | `{ key, age, ttl }`    |
| `"set"`        | `cache.set(k,v)` storing a previously unseen key                     | `{ key, value, prev }` |
| `"update"`     | `cache.set(k,v)` for an existing key                                 | `{ key, value, prev }` |
| `"evict"`      | `cache.del(k)` removed an existing key                               | `{ key, prev }`        |
| `"invalidate"` | `cache.invalidate(matcher)` is called                                | `{ matcher }`          |
| `"clear"`      | `cache.clear()` is called                                            | `{}`                   |

### Revalidation & persistence events

| Event          | When it fires                                       | Payload shape                               |
| -------------- | --------------------------------------------------- | ------------------------------------------- |
| `"revalidate"` | Starting a per-key revalidation attempt             | `{ key }`                                   |
| `"refresh"`    | A key was refreshed with `fetcher` result           | `{ key, value }`                            |
| `"persist"`    | A persistence dump was written to `localStorage`    | `{ size }`                                  |
| `"error"`      | A handled error occurred inside observer operations | `{ where, error, key? }` (varies by source) |

> **Warning**
> `"error"` is an event with a payload describing the error (stringified).
> Separately, plugins may receive `onError(err)` for exceptions thrown during queued task execution (see §9).

---

## **6.2 Lanes & Scheduling**

Many observer APIs accept `opts.lane`:

* `"high"` → lane 0 (processed first)
* `"normal"` → lane 1 (default)
* `"low"` → lane 2 (processed last; supports coalescing for some operations)

Lanes affect when callbacks run relative to other queued observer work.

### Coalescing behavior (low lane only)

Some low-lane tasks set an internal `fn.__id` to coalesce duplicates (last-write-wins) between drains:

* `"hit:<key>"`
* `"watch:<key>"`
* `"pat:<key>"` (pattern observer updates)

This prevents floods of redundant low-priority notifications.

---

# **7. Full Method Reference**

## **7.1 `observer.on(eventName, handler, opts?)`**

### Signature

```js
on(
  eventName: string,
  handler: (payload: any) => void,
  opts?: { lane?: "high" | "normal" | "low" }
): () => void
```

### Behavior

* Registers a listener for a **specific event name**.
* Handler execution is queued onto the observer scheduler (lane-aware).
* Returns an `off()` disposer that removes the listener.

### Side effects

* Increments internal `listenersCount` signal.
* Decrements on disposer call.

### Examples

#### Example A — Subscribe to writes

```js
const off = observer.on("set", ({ key, value, prev }) => {
  console.log("new key:", key, value, "prev:", prev);
});

cache.set("a", 1);
await observer.flush();
off();
```

#### Example B — Low-priority hit logging

```js
observer.on(
  "hit",
  ({ key }) => console.log("cache hit:", key),
  { lane: "low" }
);
```

---

## **7.2 `observer.observe(keyOrMatcher, opts?)`**

### Signature

```js
observe(
  keyOrMatcher:
    | string
    | { tag: string }
    | ((ctx: { key: string, value: any }) => boolean),
  opts?: { lane?: "high" | "normal" | "low" }
): { value: Signal<any>, stop: () => void }
```

### What it returns

An object with:

* `value`: a signal you can read (`value()`) and subscribe/bind to
* `stop()`: stops pattern observers, or (for exact-key observe) decrements listener count

### Matcher forms (important)

#### 1) Exact key: `"user:1"`

* If the string **does not include `*`** and does **not** end with `:`, the observer treats it as **an exact key**.
* `value` is the per-key signal for that key.

#### 2) Prefix: `"user:"` (trailing colon)

* If the string ends with `":"`, it is treated as a **prefix match** via `k.startsWith(prefix)`.

#### 3) Glob: `"user:*"`

* If the string contains `"*"`, it becomes a minimal glob regex (supports `*` only).

#### 4) Tag: `{ tag: "session" }`

* Matches keys associated with that tag in the tag index (see §8.3).

#### 5) Predicate: `(ctx) => boolean`

* The predicate receives `{ key, value }` (object form) and must return truthy to include.

> **Warning (Confirmed)**
> Predicate shapes differ across APIs:
>
> * `observe(predicate)` calls predicate as `predicate({ key, value })`
> * `invalidate(predicate)` and `revalidate(predicate)` call predicate as `predicate(key)`
>
> If you reuse the same function, it may not behave as expected.

### Pattern observer output shape

For non-exact observers (glob/prefix/tag/predicate), `value()` returns an object like:

```js
{
  "user:1": { ... },
  "user:2": { ... }
}
```

Updates are applied by shallow-cloning and overwriting keys.

### Initial fill behavior

Pattern observers do an initial scan of existing keys:

* Prefer `cache._raw.keys()` if available
* Otherwise scan `seenKeys` tracked by the observer

The scan is **time-sliced** under the same scheduling policy (`budgetMs`, `schedule`) to avoid blocking.

### Examples

#### Example A — Observe a single key reactively

```js
const h = observer.observe("profile");
console.log(h.value()); // current cached value (or undefined)

cache.set("profile", { name: "Ada" });
await observer.flush();

console.log(h.value()); // { name: "Ada" }
h.stop();
```

#### Example B — Observe a prefix collection (`"user:"`)

```js
const users = observer.observe("user:"); // prefix match: user:*
cache.set("user:1", { id: 1 });
cache.set("user:2", { id: 2 });

await observer.flush();
console.log(users.value());
// => { "user:1": {id:1}, "user:2": {id:2} }

users.stop();
```

#### Example C — Observe by tag (requires `__tags` on values)

```js
cache.set("item:1", { id: 1, __tags: ["catalog"] });
cache.set("item:2", { id: 2, __tags: ["catalog"] });

const catalog = observer.observe({ tag: "catalog" });
await observer.flush();

console.log(Object.keys(catalog.value())); // ["item:1","item:2"]
catalog.stop();
```

---

## **7.3 `observer.select(selector, deps?, opts?)`**

### Signature

```js
select(
  selector: (get: (key: string) => any) => any,
  deps?: string | Array<string | { tag: string }>,
  opts?: {
    lane?: "high" | "normal" | "low",
    structural?: boolean,
    equals?: (a: any, b: any) => boolean
  }
): Signal<any>
```

### Description

Creates a derived signal `out` whose value is computed by:

* Providing `selector(get)` with a `get(key)` function that reads from:

  * an existing per-key signal if one exists, otherwise `cache.get(key)`
* Scheduling recomputation via the observer’s queue (lane-aware)

### Dependency wiring rules

✅ Confirmed:

* If `deps` is provided (string or array), the observer subscribes to those key-signals and schedules recompute when they change.
* If `deps` is **not** provided, it falls back to recompute on `version()` changes (triggered by `cache.clear()` and any “structural change” bumps).

> **Note**
> `deps` is a performance hint. Without it, `select()` won’t automatically recompute on ordinary key updates unless those updates also affect `version()` (they don’t).

### Equality rules

* If `opts.equals` is a function, it is used.
* Else if `opts.structural === true`, equality is `stableStringify(a) === stableStringify(b)`.
* Else equality is strict reference equality (`a === b`).

### Examples

#### Example A — Derived count of a set of keys

```js
const total = observer.select(
  (get) => (get("a") || 0) + (get("b") || 0),
  ["a", "b"]
);

cache.set("a", 2);
cache.set("b", 3);

await observer.flush();
console.log(total()); // 5
```

#### Example B — Structural equality to avoid churn

```js
const summary = observer.select(
  (get) => ({ a: get("a"), b: get("b") }),
  ["a", "b"],
  { structural: true }
);

// Setting equivalent object values won't trigger out.set(...) if stableStringify matches.
```

---

## **7.4 `observer.watch(key, cb, opts?)`**

### Signature

```js
watch(
  key: string,
  cb: (next: any, prev: any, meta: { key: string }) => void,
  opts?: { lane?: "high" | "normal" | "low" }
): () => void
```

### Description

Watches a **single key** and invokes `cb(next, prev, { key })` when the key’s signal changes.

### Error handling

If `cb(...)` throws, the observer emits an `"error"` event:

```js
emit("error", { where: "watch", error: "..." }, HIGH)
```

### Important dependency note

This method calls `s.subscribe(...)` on the signal created by `signal(...)`.

✅ Confirmed in this module’s code:

* `watch()` assumes the signal instance supports `.subscribe(cb) → disposer`.

If your signal implementation does not provide `.subscribe`, `watch()` will fail at runtime.

### Examples

#### Example A — Observe changes with previous value

```js
const off = observer.watch("token", (next, prev) => {
  console.log("token changed:", prev, "→", next);
});

cache.set("token", "a");
cache.set("token", "b");

await observer.flush();
off();
```

#### Example B — Low lane coalescing

```js
observer.watch(
  "search",
  (next) => console.log("search:", next),
  { lane: "low" }
);
```

---

## **7.5 `observer.misses(cb, opts?)`**

### Signature

```js
misses(
  cb: (payload: { key: string, ts: number }) => void,
  opts?: { lane?: "high" | "normal" | "low" }
): () => void
```

### Description

Convenience alias for:

```js
observer.on("miss", cb, opts)
```

### Example

```js
observer.misses(({ key }) => console.log("cache miss:", key));
cache.get("unknown");
await observer.flush();
```

---

## **7.6 `observer.metrics()`**

### Signature

```js
metrics(): {
  counts: Record<string, number>,
  hist: Record<string, number[]>,
  listeners: number,
  size: number,
  last: { event: string | null, key: any, dt: number }
}
```

### Description

Returns a snapshot of instrumentation:

* `counts[event]` increments per emitted event
* `hist[event]` buckets event handling durations
* `listeners` is the internal listener count
* `size` is `cache._raw.size` if available, else the observer’s seen-key count
* `last` stores last event name + duration

> **Note (Confirmed)**
> `last.key` exists in the object but is never set by current code (it stays `null`). Treat it as reserved.

### Example

```js
cache.set("a", 1);
cache.get("a");
cache.get("missing");

await observer.flush();
console.log(observer.metrics());
```

---

## **7.7 `observer.flush()`**

### Signature

```js
flush(): Promise<void>
```

### Description

Drains all queued work (including coalesced low-lane tasks) until empty.

Use this in:

* tests
* deterministic UI flows
* ensuring observers have processed recent cache operations

### Example

```js
cache.set("a", 1);
await observer.flush(); // guarantees events/signals updated
```

---

## **7.8 `observer.pause()` / `observer.resume()`**

### Signatures

```js
pause(): void
resume(): void
```

### Behavior

* `pause()` prevents `enqueue(...)` from recording new queued work.
* `resume()` re-enables scheduling and triggers a drain “tick” if queues contain work.

> **Warning**
> While paused, operations that rely on queued work (events, pattern updates, select recomputes) may not run until resumed.

---

## **7.9 `observer.invalidate(matcher, opts?)`**

### Signature

```js
invalidate(
  matcher: any,
  opts?: { broadcast?: boolean }
): void
```

### Behavior

Calls `cache.invalidate(matcher)` (the patched version), then optionally broadcasts invalidation cross-tab.

✅ Confirmed broadcast behavior:

* Only broadcasts if `{ broadcast: true }`.
* Broadcast message includes `{ scope: "rnr-cache", from: INSTANCE_ID, kind: "invalidate", matcher }`.

### Matcher semantics (as implemented by patched `cache.invalidate`)

`cache.invalidate(arg)` supports:

* `arg == null` → invalidate all
* `typeof arg === "string"` → glob (`*` supported)
* `typeof arg === "function"` → predicate called as `arg(key)`
* `{ tag: string }` → tag membership match

> **Warning**
> Unlike `observe("prefix:")`, invalidation does **not** implement special `":"` prefix behavior.
> Use globs (e.g. `"user:*"`) for prefix-like invalidation.

### Example

```js
observer.invalidate("user:*", { broadcast: true });
```

---

## **7.10 `observer.revalidate(matcher, opts?)`**

### Signature

```js
revalidate(
  matcher: string | { tag: string } | ((key: string) => boolean) | any,
  opts?: { timeoutMs?: number, broadcast?: boolean }
): Promise<void>
```

### Requirements

* `cfg.fetcher` must be a function, otherwise `revalidate()` is a no-op.

### Fetcher signature (exact)

```js
fetcher(key, prev, meta, signal) => Promise<any>
```

Where:

* `key` is the cache key
* `prev` is `cache.get(key)` at refresh time
* `meta` is `{ age: (orig.info && orig.info(key)) || null }`
* `signal` is an `AbortSignal` when `AbortController` exists, else `undefined`

> **Note (Confirmed Quirk)**
> `meta.age` actually holds the entire return of `cache.info(key)` (or `null`), not just an age number.

### Singleflight behavior (per key)

During revalidation:

* If a key is already in-flight, it is skipped.
* Each key gets an entry `inFlight.set(key, { p, ac })`.

### Scheduling / time slicing

Key iteration is performed via `timeSlice(...)` from `helpers.js`, using the observer’s `{ sliceMs: budgetMs, mode: schedule }`.

### Events

For each revalidated key:

* emits `"revalidate"` (HIGH)
* calls `fetcher(...)`
* writes `cache.set(key, value)`
* emits `"refresh"` (NORMAL)
* schedules persistence **if persistence is enabled** (see §8.4)

Errors emit `"error"` with `{ where: "revalidate", key, error }`.

### Example A — SWR refresh by glob

```js
const observer = createCacheObserver(cache, {
  fetcher: async (key, prev) => {
    const res = await fetch(`/api/cache/${encodeURIComponent(key)}`);
    return res.json();
  }
});

await observer.revalidate("user:*");
await observer.flush();
```

### Example B — Timeout + broadcast

```js
await observer.revalidate("feed:*", {
  timeoutMs: 50,      // stop iterating keys after 50ms elapsed
  broadcast: true     // notify other tabs to revalidate too
});
```

---

## **7.11 `observer.use(plugin)` and `observer.bus`**

### Signature

```js
use(plugin: object): () => void
bus: { use(plugin): () => void, call(name: string, ...args): boolean }
```

### Description

* `observer.use(plugin)` is a convenience wrapper around `bus.use(plugin)`
* `observer.bus` exposes the bus directly for advanced workflows

Plugins can implement:

* `onEvent({ ev, payload })`
* `onMetric({ counts, ev, dt })`
* `onError(error)`

(See §9 for full plugin hook reference.)

### Example — Install a logger

```js
observer.use({
  onEvent({ ev, payload }) {
    console.log("[cache]", ev, payload);
  }
});
```

---

# **8. Instrumented Cache Method Semantics**

This section documents what changes once the observer patches your cache.

## **8.1 Patched `cache.get(key)`**

✅ Confirmed behavior:

* Calls original `get`
* If value is non-nullish:

  * optionally emits `"hit"` on LOW lane (coalesced per key)
  * updates existing per-key signal if present
* If value is nullish:

  * optionally emits `"expire"` if `cache.info(key)` reports expired
  * emits `"miss"`

> **Warning**
> A cache value of `null` is treated as a miss.

---

## **8.2 Patched `cache.set(key, value, ttl?, swr?)`**

✅ Confirmed behavior:

* Determines whether key “existed” via `cache.has` or `seenKeys`.
* Emits:

  * `"set"` (HIGH) if new key
  * `"update"` (NORMAL) if existing key
* Updates:

  * per-key signal (`sigForKey(key).set(value)`)
  * `lastValue` mapping (used for `prev`)
  * `seenKeys`

### Tag indexing from `value.__tags`

If `value.__tags` is an array, the observer adds `key` to each tag’s key-set.

> **Warning (Confirmed)**
> Tag indexing is **additive** on updates:
>
> * Keys are added to tag sets when a value contains `__tags`.
> * There is no removal of “old tags” when a value changes tags.
> * Cleanup happens on `del()` and `clear()` only.

---

## **8.3 Patched `cache.del(key)`**

✅ Confirmed behavior:

* Deletes key via original `del` if present, else attempts `cache._raw.delete(key)`
* If key existed:

  * clears per-key signal to `undefined` (queued)
  * removes key from tag index (removes from all tag sets)
  * removes from pattern observer outputs
  * emits `"evict"` (HIGH)

---

## **8.4 Patched `cache.clear()`**

✅ Confirmed behavior:

* Clears underlying store via original `clear` or `cache._raw.clear()`
* Sets all key signals to `undefined`
* Resets all pattern observer outputs to empty objects
* Clears indices/maps (`seenKeys`, `lastValue`, `tagIndex`)
* Increments internal `version` signal (used by `select()` fallback)
* Emits `"clear"` (HIGH)

---

## **8.5 Patched `cache.invalidate(arg)`**

✅ Confirmed behavior:

* If your cache had an original `invalidate`, it calls it.
* Otherwise it scans keys and deletes those matching target.

Matching rules:

* `null/undefined` → match all
* string → glob (supports `*` only)
* function → called as `fn(key)`
* `{ tag: string }` → uses tag index membership

Emits `"invalidate"` (HIGH).

---

# **9. Plugin Hook Reference**

Plugins are objects installed via `plugins: []`, `observer.use(plugin)`, or `observer.bus.use(plugin)`.

## **9.1 `plugin.onEvent({ ev, payload })`**

Called whenever the observer emits an event (hit/miss/set/update/etc).

```js
observer.use({
  onEvent({ ev, payload }) {
    // ev: string
    // payload: any (event-specific)
  }
});
```

## **9.2 `plugin.onMetric({ counts, ev, dt })`**

Called when internal metrics bump for an event emission.

* `counts` is the live counter object (not cloned)
* `ev` is the event name
* `dt` is duration measured around bus/event processing

```js
observer.use({
  onMetric({ counts, ev, dt }) {
    if (dt > 10) console.warn("slow event:", ev, dt);
  }
});
```

## **9.3 `plugin.onError(err)`**

Called when a queued task throws while draining.

This is separate from the `"error"` event.

```js
observer.use({
  onError(err) {
    console.error("observer task failed:", err);
  }
});
```

> **Tip**
> Use both surfaces:
>
> * `"error"` event for structured operational failures (`where: "persist"`, `"watch"`, `"revalidate"`)
> * `onError(err)` for unexpected thrown exceptions inside queued tasks

---

# **10. Chapter Summary**

In this chapter you now have the complete, source-accurate API reference for `cache-observer.js`, including:

* All exports (`createObserverBus`, `createCacheObserver`)
* Full options table with real defaults
* Full observer surface (`on`, `observe`, `select`, `watch`, …)
* Event names + payloads
* Scheduling/lanes semantics
* Exact matcher behaviors and important inconsistencies (predicate shapes, prefix vs glob)
* Plugin hooks (`onEvent`, `onMetric`, `onError`)
* Guaranteed side effects (cache method patching + helper policy sync)

---

**Reply: “Begin Chapter 6” to continue.**

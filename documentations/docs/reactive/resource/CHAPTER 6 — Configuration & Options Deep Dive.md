# **RawNode Reactive — `resources/assets/js/reactive/libs/resource.js` Documentation**

## **CHAPTER 6 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter documents **every configuration option** supported by **`resource(fetcher, opts)`**, with a focus on:

* What each option **actually changes at runtime**
* How **defaults are computed**
* Which options are **delegated to the cache** (`createCache`)
* Which options are currently **declared but not implemented** (and what that means for production code)

> Note
> This chapter intentionally goes deeper than the API reference. If you want signatures and return shapes, see **CHAPTER 5 — API Reference**.

---

# **2. `ResourceOptions` at a Glance**

`resource(fetcher, opts)` accepts a single options object (`opts`) that controls **identity**, **caching**, **staleness**, **dedupe**, **retry**, **suspense**, and **event scheduling**.

## **2.1 Options Table**

| Option                   | Type (as implemented)                                |                         Default | Meaning                                                                    | Status                                                  |
| ------------------------ | ---------------------------------------------------- | ------------------------------: | -------------------------------------------------------------------------- | ------------------------------------------------------- |
| `key`                    | `string \| (() => string)`                           |                  auto-generated | Stable identity for cache lookup & dedupe.                                 | ✅ Confirmed                                             |
| `cache`                  | `ReturnType<typeof createCache>`                     |              created internally | Cache instance used for storage + SWR + mutations.                         | ✅ Confirmed                                             |
| `ttl`                    | `number`                                             |                             `0` | Cache TTL in ms. `0` effectively disables TTL.                             | ✅ Confirmed                                             |
| `swr`                    | `false \| true \| number`                            |                             `0` | Stale-while-revalidate window in ms (see §5).                              | ✅ Confirmed (docs comment in code is outdated)          |
| `dedupeWindow`           | `number`                                             |      from cache policy or `200` | Coalesce identical inflight refreshes across instances.                    | ✅ Confirmed                                             |
| `gcMaxSize`              | `number`                                             |                          `1000` | Cache max entries (LRU capacity) **only when resource creates the cache**. | ✅ Confirmed                                             |
| `revalidateOnFocus`      | `boolean`                                            |                         `false` | Refresh on focus / visibility changes (see §10).                           | 🧪 Works, but cleanup has a lifecycle caveat            |
| `revalidateOnReconnect`  | `boolean`                                            |                         `false` | Refresh on `online` event (see §10).                                       | 🧪 Works, but cleanup has a lifecycle caveat            |
| `revalidateOnVisibility` | `boolean`                                            |                         `false` | Intended: refresh when visible.                                            | ⚠️ Declared, not used by this module                    |
| `initialData`            | `any`                                                |                     `undefined` | Seeds the public `data()` signal.                                          | ✅ Confirmed (but does not populate cache)               |
| `persist`                | `boolean \| { driver?, keyPrefix? }`                 |                         `false` | Enables cache persistence **when resource creates the cache**.             | ✅ Confirmed (but `driver` is ignored here)              |
| `retry`                  | `{ attempts?, backoff?, baseDelayMs?, maxDelayMs? }` |                      attempts=1 | Retry policy for `refresh()` failures (see §8).                            | ✅ Confirmed                                             |
| `priority`               | `"low" \| "normal" \| "high"`                        |                      `"normal"` | Lane used by internal event fan-out scheduling (see §7).                   | ✅ Confirmed                                             |
| `suspense`               | `boolean`                                            |                         `false` | `get()` throws a Promise until ready (see §9).                             | ✅ Confirmed                                             |
| `transform`              | `{ serialize?, deserialize? }`                       |                     `undefined` | Intended: data transforms for SSR/persist boundaries.                      | ⚠️ Declared, not applied in this module’s runtime paths |
| `fetcherContext`         | `any`                                                |                     `undefined` | Passed to fetcher as `ctx`.                                                | ✅ Confirmed                                             |
| `abortable`              | `boolean`                                            |                     *(ignored)* | Intended: disable AbortController usage.                                   | ⚠️ Declared, not used (always aborts when possible)     |
| `onSuccess`              | `(data, meta) => void`                               |                     `undefined` | Called after successful refresh.                                           | ✅ Confirmed                                             |
| `onError`                | `(err, meta) => void`                                |                     `undefined` | Called after refresh failure.                                              | ✅ Confirmed                                             |
| `onSettled`              | `(resOrErr, meta) => void`                           |                     `undefined` | Called after refresh resolves/rejects.                                     | ✅ Confirmed                                             |
| `schedule`               | `{ mode?, sliceMs? }`                                | `{mode:"microtask", sliceMs:7}` | Controls cooperative fan-out yielding (see §7).                            | ✅ Confirmed                                             |

---

# **3. The Most Important Option: `cache`**

## **3.1 Default behavior: each `resource()` gets its own cache**

If you **don’t** pass `opts.cache`, `resource()` creates one internally:

* `ttl` and `swr` are applied to that cache
* `gcMaxSize` becomes the cache’s LRU max size
* `persist` toggles persistence for that cache namespace

This is convenient for small use-cases, but it’s often not what you want in an app.

> Warning
> If you create multiple resources without passing a shared `cache`, you likely end up with **multiple isolated caches**. That can reduce dedupe effectiveness and make hydration/persistence harder to manage globally.

## **3.2 Recommended: create a shared cache once and pass it to every resource**

```js
import { createCache } from "./create-cache.js";
import { resource } from "./resource.js";

const appCache = createCache({
  ttl: 30_000,
  swr: 30_000,
  maxSize: 2000,
  schedule: { mode: "microtask", sliceMs: 7 },
  persist: false,
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const users = resource(async (params, { signal, ctx }) => {
  await sleep(80);
  if (signal?.aborted) throw new Error("aborted");
  return [{ id: 1, name: "Ada" }, { id: 2, name: "Linus" }];
}, {
  cache: appCache,
  key: () => "users:index",
  ttl: 30_000,
  swr: 30_000,
});
```

### Why this matters

* **One cache** means:

  * better cross-resource reuse
  * a single SSR snapshot (`cache.serialize()`)
  * consistent persistence policy
  * more predictable dedupe/revalidation behavior

---

# **4. Keying & Identity: `key`**

The `key` determines:

* where data is stored in the cache
* how inflight requests are coalesced (singleflight/dedupe)
* what the dev/event plugin system reports (`{ key: ... }`)

## **4.1 Forms**

### **`key: "static-string"`**

```js
const profile = resource(fetchProfile, { key: "profile:me" });
```

### **`key: () => "computed-string"`**

```js
const profile = resource(fetchProfile, {
  key: () => `profile:${window.__userId}`,
});
```

> Tip
> Prefer a function key when your identity depends on external state (auth, locale, tenant, etc.). It keeps the resource stable even if you call `load(...)` later.

## **4.2 Default key (when `key` is omitted)**

If no key is provided, the module uses a stable serializer:

* Before `load(...)`, the resource starts with `stableStringify("default")`
* When you call `load(...args)`, the key becomes `stableStringify(args)` (based on the load arguments)

This serializer is **order-stable for objects** (sorts keys), supports arrays, and tolerates cycles with `$ref` markers.

> Note
> The default key is deterministic, but it may not match the “semantic” identity you intend. For app code, using an explicit key is usually clearer.

---

# **5. Freshness & Staleness: `ttl` + `swr` + `isStale()`**

## **5.1 TTL basics**

* `ttl: 0` means “no TTL enforcement” at the resource level.
* `ttl > 0` enables staleness computation.

The resource tracks “freshness time” via its own signal:

* `updatedAt()` is set when:

  * the cache-backed handle provides a defined value
  * `refresh()` succeeds

## **5.2 `swr` as implemented (important nuance)**

Although the JSDoc comment labels `swr` as boolean, the implementation treats it like:

* `swr === false` → **0**
* `swr === true` → uses **`ttl`** as the SWR window
* `swr` as a number → that number is used as ms

### `isStale()` semantics

`isStale()` becomes `true` only when:

* `Date.now() > updatedAt + ttl`

…and if `swr > 0`, only while:

* `Date.now() <= updatedAt + ttl + swr`

That means:

* with `swr: 0`, `isStale()` stays `true` once TTL has passed
* with `swr > 0`, `isStale()` is `true` **only during the SWR window**, then becomes `false` again afterward

> Warning
> `isStale()` currently behaves like **“stale-but-servable during SWR window”**, not “data is older than TTL forever”. If you want “older-than-ttl” semantics, prefer `swr: 0` or implement your own derived check from `updatedAt()`.

## **5.3 Practical recommendation**

* For “simple TTL caching”:

  * `ttl: 30_000, swr: 0`
* For “SWR-like serve-stale-briefly while revalidating”:

  * `ttl: 30_000, swr: 30_000` (or `swr: true`)

---

# **6. Seeding & Hydration: `initialData`**

`initialData` seeds the **public `data()` signal**, but it **does not write into the cache**.

### What that means

* `resource(..., { initialData })`:

  * `data()` starts as that value
  * `peek()` can still return `undefined` until a fetch writes through to cache

```js
import { resource } from "./resource.js";

const r = resource(async () => "server-seeded", {
  key: "demo",
  initialData: "SSR value",
});

console.log(r.data()); // "SSR value"
console.log(r.peek()); // very likely undefined (seed does not populate cache)
```

> Tip
> For true SSR → hydration consistency, prefer:
>
> * app-level `cache.serialize()` on the server
> * `cache.hydrate(snapshot)` on the client
>
> Then create resources with `cache: appCache` so they see hydrated values immediately.

---

# **7. Cooperative Fan-Out & Scheduling: `priority` + `schedule`**

This module has a small internal scheduler used for:

* event handlers registered via `res.on(...)`
* `onSuccess` / `onError` / `onSettled` callbacks
* plugin bus notifications (best-effort)

It uses **3 lanes**:

* `high` (lane 0)
* `normal` (lane 1)
* `low` (lane 2)

## **7.1 `priority`**

```js
const r = resource(fetchSomething, {
  key: "big-job",
  priority: "low", // callbacks/events are delivered in the low-priority queue
});
```

Use cases:

* `"high"`: latency-sensitive UI reactions (spinners, route transitions)
* `"normal"`: default
* `"low"`: telemetry, logs, background sync UI

## **7.2 `schedule`**

Controls how the queue yields when work remains:

* `mode: "microtask"` → yields via resolved Promise (fast, minimal delay)
* `mode: "raf"` → yields via `requestAnimationFrame` when available
* `mode: "idle"` → yields via `requestIdleCallback` when available (with timeout)

`sliceMs` controls how long the scheduler drains `normal/low` queues per slice.

```js
const r = resource(fetchSomething, {
  key: "render-heavy",
  priority: "low",
  schedule: { mode: "raf", sliceMs: 8 },
});
```

> Tip
> For UI-heavy pages, `mode: "raf"` is a good default. It allows the browser to paint between callback bursts.

---

# **8. Retry Policy: `retry`**

`retry` is only used by `refresh()` (and anything that calls it, such as `load()` and `revalidate()`).

Default retry policy (if you provide no `retry`):

* `attempts: 1` (no retries)
* `backoff: "exponential"`
* `baseDelayMs: 250`
* `maxDelayMs: 2000`

### Backoff types

* `"fixed"` → always `baseDelayMs`
* `"jitter"` → randomized delay, capped by `maxDelayMs`
* `"exponential"` → `baseDelayMs * 2^(attempt-1)`, capped by `maxDelayMs`

## **8.1 A resilient network retry preset**

```js
const r = resource(fetchSomething, {
  key: "network:flaky",
  retry: {
    attempts: 3,
    backoff: "jitter",
    baseDelayMs: 200,
    maxDelayMs: 1500,
  },
});
```

## **8.2 Overriding retry per refresh call**

`refresh()` accepts `userOpts.retry`, merged over `opts.retry`.

```js
await r.refresh({
  reason: "manual-retry",
  retry: { attempts: 5, backoff: "exponential", baseDelayMs: 150, maxDelayMs: 3000 },
});
```

> Note
> If retries exhaust, the last error is re-thrown and `status()` becomes `"error"`.

---

# **9. Suspense Mode: `suspense`**

If `suspense: true`, then `get()` behaves like a Suspense read:

* If loading or no data: **throws a Promise** (the `refresh()` Promise)
* If error: **throws the error**
* Otherwise: returns the current value

```js
const r = resource(async () => "ok", { key: "suspense-demo", suspense: true });

try {
  const value = r.get();  // may throw Promise before ready
  console.log("Value:", value);
} catch (thrown) {
  if (thrown && typeof thrown.then === "function") {
    await thrown;         // wait for the refresh promise
    console.log("Now:", r.get());
  } else {
    console.error("Error:", thrown);
  }
}
```

> Warning
> Suspense mode is powerful but sharp: **you must catch** thrown promises/errors in your call site. This is best used in frameworks or renderers designed for it.

---

# **10. Auto Revalidation Triggers: Focus / Reconnect / Visibility**

## **10.1 `revalidateOnFocus`**

When enabled, the module registers:

* `visibilitychange` → if `document.visibilityState === "visible"` then refresh
* `focus` → refresh

```js
const r = resource(fetchSomething, {
  key: "focus-refresh",
  revalidateOnFocus: true,
});
```

## **10.2 `revalidateOnReconnect`**

Registers:

* `online` → refresh

```js
const r = resource(fetchSomething, {
  key: "online-refresh",
  revalidateOnReconnect: true,
});
```

## **10.3 Lifecycle caveat (important)**

This module tries to unregister those event listeners using `onCleanup(...)`.

However, `onCleanup(...)` only registers cleanups when called **inside an active reactive execution context** (effect/computed). If `resource()` is created outside such a context (common in app initialization), those cleanups may **not** run automatically.

> Warning
> If you create many short-lived resources with `revalidateOnFocus` / `revalidateOnReconnect`, you may accumulate extra global event listeners.

### Production recommendation

* Prefer cache-level focus/reconnect invalidation (configured on your **shared cache**) for most apps.
* Use per-resource focus/reconnect options only when the resource instance is long-lived (app lifetime), or when you have a known reactive scope that will execute cleanup.

## **10.4 `revalidateOnVisibility`**

`revalidateOnVisibility` is declared in the options typedef, but it is **not referenced** by the module. In practice:

* use `revalidateOnFocus` if you want “when visible” behavior

---

# **11. Persistence: `persist`**

`persist` only affects behavior when **the resource creates its own cache** (i.e., when you don’t pass `opts.cache`).

### What the module does

* `persist: true` enables persistence on the internal cache
* If `persist` is an object and has `keyPrefix`, that value is used as the cache namespace
* The `driver` field (if provided) is ignored here; actual driver selection is delegated to `createCache`

```js
const r = resource(fetchSomething, {
  key: "persisted:thing",
  persist: { keyPrefix: "my-app" }, // becomes persistKey in cache
  ttl: 60_000,
  swr: true,
});
```

> Tip
> For real apps, persistence is best applied at the **shared cache** level:
>
> * `const cache = createCache({ persist: true, persistKey: "my-app" })`
> * pass `cache` to every `resource(...)`

---

# **12. Callback Hooks: `onSuccess`, `onError`, `onSettled`**

These hooks are called **asynchronously through the internal fan-out queue**, respecting `priority` and `schedule`.

### Meta payload

All three receive `meta` shaped like:

```js
{ key: string }
```

## **12.1 `onSuccess(data, meta)`**

Called after a successful refresh and after cache write-through.

## **12.2 `onError(err, meta)`**

Called after refresh failure, after the resource sets `status("error")`.

## **12.3 `onSettled(resOrErr, meta)`**

Called in `.finally()`.

Important nuance: the first argument is:

* the error object if `error()` exists
* otherwise the current `data()`

So it is **not** `(data, error)`—it’s one-or-the-other.

```js
const r = resource(fetchSomething, {
  key: "hooks",
  onSuccess(data, meta) {
    console.log("success", meta.key, data);
  },
  onError(err, meta) {
    console.warn("error", meta.key, err);
  },
  onSettled(resOrErr, meta) {
    console.log("settled", meta.key, resOrErr);
  },
});
```

---

# **13. Recommended Presets**

These are production-friendly presets aligned with the module’s real behavior.

## **13.1 App-default SWR cache + normal priority resources**

```js
import { createCache } from "./create-cache.js";
import { resource } from "./resource.js";

const cache = createCache({
  ttl: 30_000,
  swr: 30_000,
  maxSize: 2000,
  schedule: { mode: "raf", sliceMs: 8 },
  persist: false,
});

const api = resource(fetchSomething, {
  cache,
  key: () => "api:something",
  ttl: 30_000,
  swr: 30_000,
  priority: "normal",
  retry: { attempts: 2, backoff: "jitter", baseDelayMs: 200, maxDelayMs: 1500 },
});
```

## **13.2 Pure TTL (no SWR window), strict freshness signaling**

```js
const strict = resource(fetchSomething, {
  cache,
  key: "strict:data",
  ttl: 10_000,
  swr: 0,
});
```

## **13.3 Background/telemetry resource (low priority callbacks/events)**

```js
const metrics = resource(fetchMetrics, {
  cache,
  key: "metrics",
  ttl: 60_000,
  swr: true,
  priority: "low",
  schedule: { mode: "idle", sliceMs: 10 },
});
```

## **13.4 Suspense-driven consumer (use carefully)**

```js
const suspenseRes = resource(fetchSomething, {
  cache,
  key: "suspense:demo",
  suspense: true,
  ttl: 15_000,
  swr: true,
});
```

---

# **14. Summary**

In this module, configuration boils down to a few key decisions:

* **Always consider passing a shared `cache`** for real apps.
* Use explicit `key` for clarity and stable identity.
* Treat `ttl` + `swr` as your freshness contract—but remember `isStale()` is “SWR-window stale”, not “older-than-ttl forever”.
* Use `priority` + `schedule` to keep your UI responsive under heavy event/callback fan-out.
* Be cautious with per-resource `revalidateOnFocus` / `revalidateOnReconnect` in highly dynamic lifecycles.

---

Reply: **“Begin Chapter 7”** to continue.

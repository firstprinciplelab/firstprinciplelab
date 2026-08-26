# **RawNode Reactive — resource.js Documentation**

## **CHAPTER 3 — Mental Model & Internal Architecture**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **3.1 What `resource()` *is* (in one sentence)**

`resource()` creates a **keyed, cache-backed, reactive async state machine** for data fetching that:

* exposes **stable signals** (`data`, `error`, `status`, …),
* delegates TTL/SWR/LRU/persistence to a shared **cache layer** (`createCache()`),
* supports **dedupe (singleflight)**, **abort**, **retry**, and **cooperative scheduling**,
* and emits **events** you can observe (and instrument via plugins) without blocking the UI.

This chapter is about how it works internally—so you can predict behavior under pressure: key changes, concurrent refreshes, stale windows, hydration, and event fan-out.

---

# **3.2 The core flow (one diagram, end-to-end)**

At runtime, a resource instance does **two** related jobs:

1. **Bind to a cache key** and mirror cache state into stable per-resource signals.
2. **Run fetches** (refresh/prefetch) with dedupe + abort + retry and write-through into the cache.

```
┌──────────────────────────────────────────────────────────────────┐
│ resource(fetcher, opts)                                           │
│                                                                  │
│  keyFn(params) ───────────────┐                                  │
│                               ▼                                  │
│                        _keyStr (string)                           │
│                               │                                  │
│                               ▼                                  │
│  bindToKey(_keyStr) ──► cache.resource({ key, ttl, swr, fetcher })│
│                               │                                  │
│         handle.data/status/isStale (cache signals)                │
│                               │  mirrored via effects            │
│                               ▼                                  │
│     data/error/status/updatedAt (stable resource signals)         │
│                               │                                  │
│                               ▼                                  │
│ refresh() ─► SINGLEFLIGHT dedupe ─► AbortController ─► fetcher()  │
│                               │                                  │
│                               ▼                                  │
│                        cache.set(key, value)                      │
│                               │                                  │
│                               ▼                                  │
│         all listeners + other resources w/ same key update        │
└──────────────────────────────────────────────────────────────────┘
```

> Note
> A **resource instance does not expose its cache instance** directly. If you want SSR snapshots, hydration, or cross-resource serialization, you should keep an **app-level cache reference** (see §3.8).

---

# **3.3 Keying & identity: the “one resource, many keys” model**

## **3.3.1 Key derivation rules**

A resource always has a **current key string** (`_keyStr`). It is computed via `keyFn`:

* If `opts.key` is a function: `keyFn = opts.key`
* Else if `opts.key` is provided: `keyFn = () => String(opts.key)`
* Else: `keyFn = (...args) => stableStringify(args.length ? args : "default")`

### Implication: default key is deterministic and “safe”

The default key is a **stable stringify** of the load parameters (cycle-tolerant, sorted object keys).

> Tip
> If you want cache-sharing across resources, your key must be **stable** and **consistent** across instances. Prefer explicit keys or deterministic parameter objects.

## **3.3.2 Key changes rebind the cache handle, but signals stay stable**

When the key changes (via `load()`), the module:

1. cancels the old cache handle (`_handle.cancel()` if available),
2. calls `bindToKey(newKey)` (creating a new cache subscription),
3. keeps the *same* exported `data/error/status` signals—so consumers don’t “lose” references.

This is a deliberate anti-footgun design: **signal identity stays stable** even when the backing key changes.

### Example: one resource, dynamic route/user key

```js
import { resource } from "./resource.js";

const userRes = resource(async (userId, { signal }) => {
  const r = await fetch(`/api/users/${userId}`, { signal });
  if (!r.ok) throw new Error("Failed to load user");
  return r.json();
}, {
  key: (userId) => `user:${userId}`,
});

// later:
await userRes.load(42); // binds to "user:42", then refreshes
await userRes.load(99); // rebinds to "user:99", same signals, new backing key
```

---

# **3.4 State machine: what changes, when, and why**

## **3.4.1 Primary public state signals**

Internally, `resource()` maintains these public signals:

* `data()` → last known good value (or `undefined`)
* `error()` → last error (or `null`)
* `status()` → one of: `"idle" | "loading" | "ready" | "refreshing" | "error"`
* `updatedAt()` → `number | null` (timestamp updated when mirrored data arrives)

Derived helpers:

* `isLoading()` → `status() === "loading" || status() === "refreshing"`
* `fetching()` → alias of `isLoading()`
* `isStale()` → computed using `updatedAt`, `ttl`, and `swr`

## **3.4.2 Status transitions (the actual runtime map)**

Even though the typedef lists more statuses, the **observable runtime transitions** are:

| From                     | Trigger                                       | To                                                                            |
| ------------------------ | --------------------------------------------- | ----------------------------------------------------------------------------- |
| `idle`                   | first `refresh()` when `data() === undefined` | `loading`                                                                     |
| `idle`                   | `refresh()` when `data() !== undefined`       | `refreshing`                                                                  |
| `loading`                | fetch success                                 | `ready`                                                                       |
| `refreshing`             | fetch success                                 | `ready`                                                                       |
| `loading` / `refreshing` | fetch error                                   | `error`                                                                       |
| `error`                  | a later `refresh()` begins                    | `refreshing` (because data is usually still present or becomes present later) |

> Note
> ✅ Confirmed: the string status `"stale"` is *defined in typedefs* but is **not set by this module**. Staleness is represented via `isStale()` and a `"stale"` **event**, not via `status("stale")`.

## **3.4.3 Staleness: TTL vs SWR window**

`isStale()` becomes `true` when:

* you have a non-null `updatedAt()`,
* `opts.ttl > 0`,
* and the current time is past `updatedAt + ttl`.

If you configured an SWR window (`opts.swr > 0`), `isStale()` stays true only until `updatedAt + ttl + swr`.
If `opts.swr === 0`, then `isStale()` stays true after TTL expiry.

> Warning
> ✅ Confirmed: SWR is **not automatically “on”** just because `ttl` is set.
> If `opts.swr` is `undefined`, it computes to `0` in this module’s numeric conversions. If you want an SWR window, set `swr: true` (meaning “use ttl as swr window”) or `swr: <ms>`.

---

# **3.5 Cache binding: what the cache owns vs what the resource owns**

## **3.5.1 The cache is the source of truth for sharing**

A resource uses `createCache()` (or your custom `opts.cache`) to manage:

* TTL eviction & expiry
* LRU capacity enforcement (via `maxSize`)
* SWR invalidation/revalidation mechanics
* persistence/cross-tab (depending on cache config)
* dedupe for cache-level prefetch/revalidate (in cache)

The resource is essentially a **reactive façade** around a per-key cache “handle”.

## **3.5.2 Why the resource mirrors cache signals instead of exporting them**

The module explicitly keeps its own stable signals:

* so signal identity remains stable even when keys change,
* so resource-local state (`error`, `status`, `updatedAt`) can be shaped consistently (`"success"` becomes `"ready"`),
* so it can emit events and run hooks without exposing internal cache handles.

> Tip
> If you want multiple components to share the same data, you should share the **key** and (ideally) the **cache instance** across resources.

---

# **3.6 Fetch lifecycle: dedupe, abort, retry, and write-through**

## **3.6.1 Refresh uses module-level singleflight**

A module-level `SINGLEFLIGHT: Map<string, { p, ac, at }>` coalesces concurrent refreshes for the **same key string**.

When you call `refresh()`:

* If another refresh for the same `_keyStr` started recently (within `dedupeWindow`), you get the **same Promise** back.
* Otherwise, it starts a new request and stores it in `SINGLEFLIGHT`.

### Dedupe window source

`dedupeWindow` is computed as:

* `opts.dedupeWindow` (if provided), else
* the cache policy’s `dedupeInterval` (if available), else
* `200ms`

## **3.6.2 Superseding requests aborts the previous request**

Before starting a new request, refresh aborts the previous resource-local `AbortController` (if present), then creates a new one.

This prevents “late arrivals” from older requests racing in and overwriting newer data.

## **3.6.3 Write-through on success**

On successful fetch:

* it sets `status("ready")`
* updates `updatedAt(Date.now())`
* calls `cache.set(_keyStr, val, { ttl })`

This cache write is crucial:

* It’s how *other consumers* see the new value.
* It enables LRU/TTL/SWR bookkeeping to stay centralized.

## **3.6.4 Retry loop is in `refresh()`, not in the cache**

`refresh()` wraps `_runOnce()` with a retry policy:

Defaults:

* `attempts: 1` (meaning: no retries unless you increase it)
* `backoff: "exponential"`
* `baseDelayMs: 250`
* `maxDelayMs: 2000`

> Note
> ✅ Confirmed: retry applies only to `refresh()` (and things calling it like `load()` and `get()` in suspense mode), not to `prefetch()`.

---

# **3.7 Events & cooperative fan-out: keeping hooks non-blocking**

This module contains a small internal scheduler to avoid long synchronous “fan-out” chains when:

* many event listeners are registered,
* hooks fire across many resources,
* analytics/instrumentation runs after fetches.

## **3.7.1 Priority lanes**

There are **three lanes**:

* `high` (drained first, bounded to 200 tasks per flush loop)
* `normal` (drained within a time budget)
* `low` (drained only if time remains)

`opts.priority` selects the default lane for a resource:

* `"high"` → lane 0
* `"normal"` (default) → lane 1
* `"low"` → lane 2

## **3.7.2 Time slicing policy**

The resource uses:

* `opts.schedule.mode`: `"microtask" | "raf" | "idle"`
* `opts.schedule.sliceMs`: time budget per flush wave (default `7ms`)

When queues aren’t empty after a wave, it yields:

* `"raf"` → `requestAnimationFrame`
* `"idle"` → `requestIdleCallback(..., { timeout: 50 })`
* `"microtask"` → resolves immediately (microtask)

## **3.7.3 What gets scheduled into the fan-out queue**

These run via the cooperative queue:

* resource `.on(event, handler)` handlers
* `opts.onSuccess`, `opts.onError`, `opts.onSettled` callbacks

> Warning
> Plugins registered via `useResourcePlugin()` are called **synchronously** in-line (errors swallowed). Keep plugin hooks fast.

## **3.7.4 Built-in event names**

The resource emits events through `.on(name, fn)` and also forwards them to plugins via `onResourceEvent`.

| Event          | When it fires                                                     |
| -------------- | ----------------------------------------------------------------- |
| `"refresh"`    | when refresh begins                                               |
| `"success"`    | after a successful fetch & cache write                            |
| `"error"`      | after a failed fetch                                              |
| `"cancel"`     | when `cancel()` is called                                         |
| `"mutate"`     | after `mutate()` completes                                        |
| `"revalidate"` | after a successful `prefetch()`                                   |
| `"stale"`      | when cache considers the value stale while `status() === "ready"` |
| `"dispose"`    | when `dispose()` runs                                             |

### Example: observe lifecycle without blocking UI

```js
const res = resource(fetchSomething, { priority: "low" });

const off = res.on("success", ({ key, value }) => {
  console.log("Resource success:", key, value);
});

// later
off();
```

---

# **3.8 Focus/reconnect behavior: cache invalidation vs direct refresh**

This module supports **resource-level** revalidation hooks:

* `opts.revalidateOnFocus`
* `opts.revalidateOnReconnect`

If enabled:

* focus/visibility triggers call `refresh({ reason: "focus" })`
* online triggers call `refresh({ reason: "online" })`

> Note
> The underlying cache layer can also invalidate entries on focus/online (depending on cache policy).
> Cache invalidation nudges background SWR. Resource-level refresh is a stronger action: it actively fetches immediately.

> Note
> ✅ Confirmed: `opts.revalidateOnVisibility` is present in the typedef but is **not read/used** by this module.

---

# **3.9 SSR & hydration mental model (and the reality of `dehydrate()`)**

## **3.9.1 The intended SSR story**

In RawNode-style SSR + hydration, the usual pattern is:

1. Server renders HTML + embeds a serialized cache snapshot.
2. Client hydrates the cache snapshot.
3. Resources bound to the same keys immediately read from the cache and optionally revalidate.

## **3.9.2 `rehydrate(cache, snap)` is the real hydration entry point**

`rehydrate(cache, snap, { revalidateOnHydrate })`:

* calls `cache.hydrate(snap)`
* optionally queues `cache.invalidate(() => true)` (microtask) to trigger revalidation

### Example: hydrate then revalidate

```js
import { createCache } from "./create-cache.js";
import { rehydrate } from "./resource.js";

const cache = createCache({ ttl: 10_000, swr: 10_000 });

rehydrate(cache, window.__RESOURCE_SNAPSHOT__, {
  revalidateOnHydrate: true,
});
```

## **3.9.3 `dehydrate()` is best treated as a shape helper**

✅ Confirmed: the current `dehydrate(res)` implementation creates a **new cache** internally and returns `cache.serialize(...)`.

Because that cache is not the same instance your resources are using, it will not reliably contain your real entries.

> Tip
> For SSR snapshots, hold onto your **app-level cache instance** and call:
>
> * `cache.serialize({ filter })` on the server
> * `cache.hydrate(snap)` on the client
>
> Then bind resources to that cache via `resource(fetcher, { cache })`.

---

# **3.10 Chapter summary: the mental checklist**

When you reason about `resource()` behavior, keep these “truths” in mind:

* **Key is everything**: cache sharing, dedupe, and updates all revolve around `_keyStr`.
* **Signals are stable**: key changes rebind internals, but exported signals remain the same.
* **Cache is the shared store**: resource writes-through on success; cache drives sharing + TTL/SWR/LRU.
* **Refresh is guarded**: singleflight dedupe + abort superseded + optional retry.
* **Staleness is a flag + event**: `isStale()` and `"stale"` events, not `status("stale")`.
* **Fan-out is cooperative**: event handlers and callbacks run time-sliced by lane and schedule mode.
* **SSR hydration should use the cache**: `rehydrate(cache, snap)` is meaningful; `dehydrate()` is not a full snapshot of live resource state.

---

# **CHAPTER 3 COMPLETE**

Reply: **“Begin Chapter 4”** to continue.

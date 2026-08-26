# **RawNode Reactive — `resources/assets/js/reactive/libs/resource.js` Documentation**

## **CHAPTER 21 — Source-Truth Appendix: Confirmed Behavior vs Delegated Behavior**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **21.1 Purpose of This Chapter**

This appendix separates the Resource module’s behavior into three categories:

1. **Implemented directly in `resource.js`**
2. **Delegated to internal dependencies**
3. **Declared, hinted, or future-facing behavior**

This matters because `resource.js` is intentionally a **façade module**.

It does not try to own every concern itself. Instead, it coordinates:

```txt
resource.js
  ├─ effect-shim.js      → signals, computed values, effects, batching, cleanup
  └─ create-cache.js     → cache storage, TTL/SWR, mutation, invalidation, hydration
```

The result is a compact but powerful async-data layer.

---

# **21.2 Source-Truth Rule**

For this module, the reliable rule is:

> If a behavior is not implemented in `resource.js`, it should be documented as delegated, optional, or unimplemented—not as a direct guarantee of the Resource module.

This keeps the API honest.

For example:

```js
resource(fetcher, {
  transform: {
    serialize(data) {
      return data;
    }
  }
});
```

`transform` is declared in the options typedef, but the current `resource.js` implementation does **not** call it during refresh, prefetch, hydrate, or cache writes.

So it belongs in the category:

```txt
Declared / future-facing, not currently applied by resource.js
```

---

# **21.3 Confirmed Direct Behaviors in `resource.js`**

The following behaviors are directly implemented by this module.

---

## **21.3.1 Resource creation**

Confirmed direct behavior:

```js
const res = resource(fetcher, opts);
```

Creates:

* public signals
* computed helpers
* a cache binding
* event queue
* local event map
* request lifecycle controls
* legacy aliases
* plugin creation hook

Public signals:

```js
data
error
status
isLoading
isStale
updatedAt
fetching
```

Public controls:

```js
refresh
prefetch
mutate
cancel
load
invalidate
revalidate
dispose
```

---

## **21.3.2 Stable public signal identity**

Confirmed direct behavior:

* `data`, `error`, `status`, and `updatedAt` are created once.
* When `load(...)` changes the key, the resource rebinds internally.
* Consumers keep the same signal references.

This enables stable integration with effects:

```js
import { effect } from "./effect-shim.js";

const stop = effect(() => {
  console.log(res.status(), res.data());
});
```

The effect does not need to be rebuilt just because the resource key changes.

---

## **21.3.3 Key selection**

Confirmed direct behavior:

```js
const keyFn =
  typeof opts.key === "function"
    ? opts.key
    : opts.key != null
      ? () => String(opts.key)
      : (...args) => stableStringify(args.length ? args : "default");
```

Practical meaning:

* function key → dynamic key
* static key → constant key
* omitted key → stable stringify of load args

Recommended production style:

```js
const user = resource(fetchUser, {
  key: (id = "unset") => `user:${id}`,
});
```

---

## **21.3.4 Parameter forwarding**

Confirmed direct behavior:

```js
await res.load(1);
```

sets:

```js
_params = 1;
```

while:

```js
await res.load(1, 2, 3);
```

sets:

```js
_params = [1, 2, 3];
```

The fetcher receives:

```js
fetcher(_params, {
  signal,
  ctx: opts.fetcherContext,
});
```

---

## **21.3.5 Refresh lifecycle**

Confirmed direct behavior:

```js
await res.refresh({ reason: "manual" });
```

The refresh path:

1. checks module-level singleflight dedupe
2. aborts previous local request controller
3. creates a new controller
4. sets status:

   * `"loading"` if no data exists
   * `"refreshing"` if data already exists
5. calls the fetcher
6. on success:

   * clears error
   * sets status to `"ready"`
   * updates `updatedAt`
   * writes through to cache
   * emits `"success"`
7. on error:

   * sets error
   * sets status to `"error"`
   * emits `"error"`
   * rethrows
8. finally:

   * emits request-end plugin hook
   * clears singleflight entry
   * schedules `onSettled`

---

## **21.3.6 Retry behavior**

Confirmed direct behavior:

`refresh()` merges retry config from:

```js
{
  attempts: 1,
  backoff: "exponential",
  baseDelayMs: 250,
  maxDelayMs: 2000
}
```

plus:

```js
opts.retry
```

plus:

```js
userOpts.retry
```

Supported backoff modes:

```txt
fixed
jitter
exponential
```

Example:

```js
await res.refresh({
  retry: {
    attempts: 3,
    backoff: "jitter",
    baseDelayMs: 200,
    maxDelayMs: 1500,
  },
});
```

---

## **21.3.7 Singleflight dedupe**

Confirmed direct behavior:

* module-level map
* keyed by resource key string
* coalesces refreshes within dedupe window

Important caveat:

```txt
Singleflight is not scoped to cache instance.
```

So if two resources share a key string but use different cache instances, dedupe can still occur.

Production rule:

```txt
Same key should mean same logical data and same shared cache.
```

---

## **21.3.8 Event queue**

Confirmed direct behavior:

Resource-local event handlers are scheduled through:

* high lane
* normal lane
* low lane

Configured by:

```js
priority: "high" | "normal" | "low"

schedule: {
  mode: "microtask" | "raf" | "idle",
  sliceMs: number
}
```

Events are best-effort:

```txt
handler errors are swallowed
```

---

## **21.3.9 Plugin bus**

Confirmed direct behavior:

```js
useResourcePlugin(plugin);
```

Registers plugin objects in a module-level Set.

Supported hooks:

```js
onResourceCreate
onRequestStart
onRequestEnd
onResourceEvent
onDispose
```

Plugin errors are swallowed.

---

## **21.3.10 Suspense read behavior**

Confirmed direct behavior:

```js
res.get();
```

If:

```js
opts.suspense === true
```

and:

```js
status() === "loading" || data() === undefined
```

then `get()` throws:

```js
refresh({ reason: "suspense" })
```

If:

```js
status() === "error"
```

and `error()` exists, `get()` throws the error.

Otherwise it returns:

```js
data()
```

---

# **21.4 Behavior Delegated to `effect-shim.js`**

The Resource module imports:

```js
import {
  signal,
  computed,
  effect,
  batch,
  onCleanup
} from "./effect-shim.js";
```

These are internal RawNode Reactive primitives.

`resource.js` depends on them but does not implement them.

---

## **21.4.1 Signals**

Delegated behavior:

```js
const data = signal(initialValue);
```

Resource assumes:

* signals are callable getters
* signals expose `.set(...)`
* setting a signal updates dependent computations/effects

The Resource module directly uses:

```js
data()
data.set(next)
status()
status.set("ready")
```

---

## **21.4.2 Computed getters**

Delegated behavior:

```js
const isLoading = computed(() => {
  return status() === "loading" || status() === "refreshing";
});
```

Resource assumes `computed(...)` returns a getter function.

---

## **21.4.3 Effects**

Delegated behavior:

`resource.js` uses `effect(...)` to mirror cache handle state into the resource’s own signals.

Example conceptual shape:

```js
const stop = effect(() => {
  const v = handle.data();

  if (v !== undefined) {
    data.set(v);
  }
});
```

The disposer returned by `effect(...)` is stored and called when the resource rebinds or disposes.

---

## **21.4.4 Batching**

Delegated behavior:

```js
batch(() => {
  data.set(v);
  error.set(null);
  status.set("ready");
});
```

Resource assumes batch groups multiple signal writes into a cleaner reactive update wave.

---

## **21.4.5 Cleanup registration**

Delegated behavior:

```js
onCleanup(() => {
  removeEventListener("focus", onFocus);
});
```

Important caveat:

```txt
Cleanup registration depends on effect-shim/reactivity context.
```

If no active reactive owner exists, cleanup may not be registered.

Therefore, resource-level focus/reconnect listeners should be used carefully.

---

# **21.5 Behavior Delegated to `create-cache.js`**

The Resource module imports:

```js
import { createCache } from "./create-cache.js";
```

The cache owns storage and cache-level policy.

---

## **21.5.1 Cache creation**

If `opts.cache` is not provided, `resource.js` creates one:

```js
const cache = opts.cache || createCache({
  ttl,
  swr,
  maxSize,
  schedule,
  persist,
  persistKey
});
```

Delegated behavior includes:

* actual map storage
* TTL enforcement
* SWR mechanics
* LRU capacity behavior
* persistence
* cache-level invalidation
* cache-level resource handle behavior
* cache-level mutation behavior
* cache hydration/serialization

---

## **21.5.2 Cache resource handle**

`resource.js` calls:

```js
cache.resource(fetcher, {
  key,
  ttl,
  swr,
});
```

The returned cache handle is expected to expose:

```js
handle.data()
handle.status()
handle.isStale()
handle.cancel()
```

Resource maps cache status:

```txt
cache "success" → resource "ready"
```

Everything else is passed through or interpreted as compatible status.

---

## **21.5.3 Cache write-through**

On refresh success, Resource calls:

```js
cache.set(_keyStr, val, {
  ttl: opts.ttl | 0,
});
```

The cache owns:

* storing the value
* updating cache metadata
* notifying cache subscribers
* applying TTL/LRU rules

---

## **21.5.4 Prefetch**

Resource calls:

```js
cache.prefetch(
  _keyStr,
  (signal) => fetcher(_params, { signal, ctx: opts.fetcherContext }),
  {
    ttl: opts.ttl | 0,
    reason: userOpts.reason || "prefetch",
  }
);
```

Resource does not implement cache prefetch semantics itself.

It only:

* awaits the cache prefetch
* emits `"revalidate"` on success
* swallows prefetch errors

---

## **21.5.5 Mutation**

Resource calls:

```js
cache.mutate(_keyStr, updaterOrValue, mopts);
```

The cache owns advanced mutation behavior, such as:

* optimistic update
* remote commit
* rollback
* conflict strategy
* offline queue participation

Resource only emits:

```js
"mutate"
```

after the cache mutation resolves.

---

## **21.5.6 Invalidation**

Resource calls:

```js
cache.invalidate(match)
```

or:

```js
cache.invalidate(() => true)
```

when no match is provided.

The cache owns:

* matching behavior
* what invalidation means internally
* how revalidation is triggered afterward

---

## **21.5.7 Hydration**

`rehydrate(cache, snap, opts)` delegates to:

```js
cache.hydrate(snap);
```

Then optionally queues:

```js
cache.invalidate(() => true);
```

when:

```js
opts.revalidateOnHydrate === true
```

The cache owns snapshot restoration.

---

# **21.6 Declared but Not Directly Implemented in `resource.js`**

These fields exist in JSDoc but are not active resource-level behavior in the provided implementation.

---

## **21.6.1 `transform`**

Declared:

```js
transform?: {
  serialize?: (data:any) => any,
  deserialize?: (raw:any) => any
}
```

Current behavior:

```txt
Not called by resource.js
```

Recommendation:

```txt
Transform in the fetcher or at your cache/SSR boundary.
```

---

## **21.6.2 `abortable`**

Declared:

```js
abortable?: boolean
```

Current behavior:

```txt
Not checked by resource.js
```

The module uses `AbortController` when available regardless of `abortable`.

Recommendation:

```txt
Handle abort policy in the fetcher.
```

---

## **21.6.3 `revalidateOnVisibility`**

Declared:

```js
revalidateOnVisibility?: boolean
```

Current behavior:

```txt
Not read by resource.js
```

Implemented related option:

```js
revalidateOnFocus
```

which attaches both:

* `visibilitychange`
* `focus`

---

## **21.6.4 `persist.driver`**

Declared:

```js
persist?: {
  driver?: "idb" | "localStorage",
  keyPrefix?: string
}
```

Current Resource-level behavior:

* uses truthiness of `persist`
* uses `keyPrefix` as cache `persistKey`
* does not use `driver`

Recommendation:

```txt
Configure persistence through an app-level cache.
```

---

# **21.7 Confirmed Status Model**

The typedef lists:

```txt
idle
loading
ready
stale
error
refreshing
```

Runtime status values actively set by `resource.js`:

```txt
idle
loading
refreshing
ready
error
```

`stale` is not actively set as a status by this module.

Stale is surfaced through:

```js
res.isStale()
```

and:

```js
res.on("stale", handler)
```

---

# **21.8 Confirmed Event Model**

Resource events emitted by this module:

| Event        | Directly emitted by `resource.js`? | Notes                                    |
| ------------ | ---------------------------------: | ---------------------------------------- |
| `refresh`    |                                  ✅ | When `_runOnce` begins                   |
| `success`    |                                  ✅ | After successful refresh                 |
| `error`      |                                  ✅ | After failed refresh                     |
| `cancel`     |                                  ✅ | When `cancel()` is called                |
| `mutate`     |                                  ✅ | After cache mutation resolves            |
| `revalidate` |                                  ✅ | After successful prefetch                |
| `stale`      |                                  ✅ | Synthetic stale signal from cache handle |
| `dispose`    |                                  ✅ | During dispose                           |

There are no other event names emitted by the provided implementation.

---

# **21.9 Confirmed Plugin Hook Model**

Resource plugin hooks directly invoked by this module:

| Hook               | Directly invoked? | Notes                        |
| ------------------ | ----------------: | ---------------------------- |
| `onResourceCreate` |                 ✅ | After resource object setup  |
| `onRequestStart`   |                 ✅ | Before fetcher invocation    |
| `onRequestEnd`     |                 ✅ | In refresh finally block     |
| `onResourceEvent`  |                 ✅ | For each `enqueueEvent(...)` |
| `onDispose`        |                 ✅ | During dispose               |

There are no other plugin hook names used by the provided implementation.

---

# **21.10 Practical “Do Not Overclaim” Matrix**

| Topic         | Correct documentation claim                                  | Incorrect overclaim                                |
| ------------- | ------------------------------------------------------------ | -------------------------------------------------- |
| Persistence   | Resource can pass persistence hints into a cache it creates  | Resource fully controls persistence driver         |
| Offline queue | Mutation delegates to cache, which may support offline queue | Resource implements offline queue                  |
| Transform     | Option exists but is not applied here                        | Resource serializes/deserializes automatically     |
| Stale status  | Resource exposes `isStale()` and emits `"stale"`             | Resource sets `status("stale")`                    |
| SSR dehydrate | Best-effort helper; use cache serialize for real SSR         | `dehydrate(resource)` extracts live resource cache |
| Abort         | Uses AbortController when available                          | `abortable:false` disables abort                   |
| Focus cleanup | Uses `onCleanup`, context-dependent                          | `dispose()` always removes focus listeners         |
| Dedupe        | Singleflight by key string                                   | Dedupe is isolated per cache                       |

---

# **21.11 Verified Integration Contract**

For production use, the confirmed contract is:

```txt
resource.js owns:
  - public Resource API
  - local reactive signals
  - refresh lifecycle
  - singleflight dedupe
  - retry loop
  - abort controller usage
  - event queue
  - resource plugin bus
  - cache binding façade

effect-shim.js owns:
  - signal behavior
  - computed behavior
  - effect scheduling/disposal
  - batching
  - cleanup registration

create-cache.js owns:
  - actual cache storage
  - TTL/SWR storage semantics
  - prefetch implementation
  - optimistic mutation
  - invalidation
  - serialization/hydration
  - persistence hints
  - cache stats/policy views
```

---

# **21.12 Recommended Documentation Language**

When writing app docs or internal team docs around this module, use wording like:

### Correct

> `resource()` writes successful refresh values through to the configured cache.

### Avoid

> `resource()` stores all values itself.

---

### Correct

> `resource().mutate()` delegates optimistic mutation behavior to the cache.

### Avoid

> `resource()` implements offline-safe optimistic mutation by itself.

---

### Correct

> `rehydrate(cache, snap)` hydrates an app-owned cache snapshot.

### Avoid

> `dehydrate(resource)` is the production SSR serialization API.

---

### Correct

> Stale data is represented via `isStale()` and the `"stale"` event.

### Avoid

> `status()` becomes `"stale"`.

---

# **21.13 Summary**

`resource.js` is best understood as a **reactive async-data façade**.

It directly provides:

* stable resource signals
* fetch lifecycle
* dedupe
* retry
* abort usage
* events
* plugin hooks
* suspense-style reads
* cache binding

It delegates:

* storage
* TTL/SWR mechanics
* mutation policy
* persistence
* hydration
* invalidation
* offline/cache internals

And it declares—but does not yet directly implement:

* `transform`
* `abortable`
* `revalidateOnVisibility`
* `persist.driver`

This separation is not a weakness. It is what keeps the module small, predictable, and composable.

---

Reply: **“Begin Chapter 22”** to continue.

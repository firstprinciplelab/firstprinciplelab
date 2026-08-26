# **RawNode Reactive — `resource.js` Documentation**

## **CHAPTER 12 — FAQ**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. FAQ Index**

This chapter answers the most common “how / why / what happens if…” questions when using **RawNode Reactive Resource** (`resource()`).

* **2.1** How is the resource key computed, and how do params affect it?
* **2.2** Can multiple resource instances dedupe the same in-flight request?
* **2.3** What’s the difference between `refresh()`, `revalidate()`, and `prefetch()`?
* **2.4** How do `ttl` + `swr` behave in practice?
* **2.5** Why doesn’t `status()` become `"stale"` even when data is stale?
* **2.6** What does `updatedAt()` mean?
* **2.7** When does `get()` throw (Suspense), and how do I handle it?
* **2.8** How do retries work, and what backoff modes exist?
* **2.9** How does `mutate()` behave (optimistic updates / remote / rollback)?
* **2.10** What’s the difference between `subscribe()` and `on(event)`?
* **2.11** How do resource plugins work, and what hooks exist?
* **2.12** How should SSR “dehydrate / rehydrate” be used with this module?
* **2.13** Do `revalidateOnFocus` / `revalidateOnReconnect` listeners clean up automatically?
* **2.14** Why do some options appear in types but don’t do anything at runtime?

---

# **2. Frequently Asked Questions**

## **2.1 How is the resource key computed, and how do params affect it?**

✅ **Confirmed**

A resource has a **cache key string** (`_keyStr`) that identifies the backing entry in the shared cache.

Key selection rules:

1. If `opts.key` is a **function**, that function is used as `keyFn`.
2. If `opts.key` is a **non-null value**, it is coerced to a string and used as a constant key.
3. Otherwise, the default key function is a **stable stringify** of the arguments you pass to `load(...)` — and if you pass no args, it uses `"default"`.

### Practical implications

* If you never call `load(...)`, the resource starts with `keyFn()` (no args) and uses the `"default"`-style key path.
* Calling `load(params)` updates `_params`, recomputes the key, and **rebinds** the resource to a different cache entry if the key changes.

### Example: default keying by params

```js
import { resource } from "./resource.js";

const user = resource(async (id, { signal }) => {
  const r = await fetch(`/api/users/${id}`, { signal });
  return r.json();
});

// Key becomes a stable string of the args you pass.
await user.load(123);
await user.load(456); // different key => different cache entry
```

> Tip
> If your params are objects, the default stable stringify sorts keys and tolerates cycles via `$ref` markers. That gives you deterministic key strings without installing a dependency.

---

## **2.2 Can multiple resource instances dedupe the same in-flight request?**

✅ **Confirmed**

Yes. `resource.js` has a **module-level singleflight map** (`SINGLEFLIGHT`) keyed by the resource key string. If another refresh happens within a dedupe window, it returns the existing promise instead of starting a new request.

### Dedupe window sources

The dedupe window is chosen like this:

* `opts.dedupeWindow`, if provided
* else `cache.policy.value().dedupeInterval`, if present
* else fallback `200ms`

### Important nuance: cancellation is **resource-local**

`cancel()` aborts **this instance’s** `_ac` controller.

If instance **A** started the request and instance **B** “joined” via singleflight, calling `cancel()` on **B** may do nothing (because B didn’t create `_ac` for that request).

> Note
> Singleflight here is about deduping *network work*, not guaranteeing that *any instance can cancel* any shared request.

---

## **2.3 What’s the difference between `refresh()`, `revalidate()`, and `prefetch()`?**

✅ **Confirmed**

### `refresh(userOpts?)`

* Runs the fetcher and updates the resource’s visible state:

  * sets `status` to `"loading"` (first load) or `"refreshing"` (subsequent)
  * on success: `status="ready"`, clears error, sets `updatedAt`, writes through to cache
  * on error: `status="error"`, sets error signal, rethrows
* Supports retry policy (see **2.8**).

### `revalidate()`

A small alias:

```js
const revalidate = () => refresh({ reason: "revalidate" });
```

✅ **Confirmed** (same behavior as refresh, different reason)

### `prefetch(userOpts?)`

* Calls the cache’s `prefetch()` to warm the cache entry
* Emits a `"revalidate"` event on success
* Swallows errors (best-effort)

> Warning
> The comment says “without touching our visible signals,” but prefetch **does write to the shared cache**, and this resource is subscribed to that cache key. In practice, `data()` may update as a result of the cache write — but **status may remain `"idle"`** because prefetch doesn’t explicitly set it.

---

## **2.4 How do `ttl` + `swr` behave in practice?**

✅ **Confirmed (in this module’s own computation)**

This module computes a local `isStale()` value using:

* `updatedAt()`
* `ttl`
* `swr`

Logic:

* If `ttl <= 0` or `updatedAt` is null → not stale
* If now > `updatedAt + ttl` → stale
* If `swr > 0`, it treats stale as being within the “stale window” until `updatedAt + ttl + swr`

Also, the cache is constructed/configured so `ttl`, `swr`, scheduling, max size, and persistence hints are delegated into `createCache(...)` when you don’t pass a cache explicitly.

### Mental model

* `ttl`: how long the cached value is considered “fresh”
* `swr`: optional additional window where the stale value can be served while background revalidation happens (cache-level behavior), while the resource can flag `isStale()`.

> Note
> The resource **does not automatically set `status="stale"`**. You should use `isStale()` for UI decisions (badges, “refreshing soon”, etc.).

---

## **2.5 Why doesn’t `status()` become `"stale"` even when data is stale?**

✅ **Confirmed**

Even though the JSDoc `ResourceStatus` type includes `"stale"`, the actual status transitions are:

* `"idle"` initially
* `"loading"` / `"refreshing"` when a fetch begins
* `"ready"` on success
* `"error"` on error

When the cache handle reports stale while the resource is `"ready"`, the resource emits a **synthetic `"stale"` event** instead of changing `status`:

```js
enqueueEvent("stale", { key: keyStr });
```



So:

* **Staleness is a boolean (`isStale()`) + an event (`"stale"`)**
* **Readiness is a status (`"ready"`)**

This separation is intentional: “data can be usable but stale.”

---

## **2.6 What does `updatedAt()` mean?**

✅ **Confirmed**

`updatedAt()` is set to `Date.now()` when:

* a refresh succeeds (in `_runOnce`)
* the cache-backed handle produces a non-`undefined` value and the resource mirrors it into `data`

### What it is (guaranteed)

* “The last time this resource observed/accepted a non-undefined value.”

### What it is not (don’t assume)

* It is **not guaranteed** to be “server timestamp” or “actual fetch start time.”
* It may update when the cache entry changes due to **another writer** (another resource instance, `cache.set`, `prefetch`, etc.).

> Tip
> If you need server-authored freshness, return `{ value, serverUpdatedAt }` from your fetcher and store that inside your data.

---

## **2.7 When does `get()` throw (Suspense), and how do I handle it?**

✅ **Confirmed**

`get()` can throw in two cases:

1. **Suspense mode** (`opts.suspense === true`) and either:

   * `status() === "loading"` **or**
   * `data() === undefined`

Then `get()` throws the promise returned by `refresh({ reason: "suspense" })`.

2. If `status() === "error"` and `error()` is truthy, it throws the error.

### Example: Suspense-style consumption

```js
import { resource } from "./resource.js";

const posts = resource(async (_, { signal }) => {
  const r = await fetch("/api/posts", { signal });
  return r.json();
}, { suspense: true });

function render() {
  try {
    const data = posts.get(); // may throw Promise or Error
    console.log("Posts:", data);
  } catch (thrown) {
    if (thrown && typeof thrown.then === "function") {
      // It's a Promise: re-render after it resolves
      thrown.then(render, render);
      return console.log("Loading...");
    }
    console.error("Failed:", thrown);
  }
}

render();
```

> Warning
> Suspense throwing is only safe if your runtime/framework expects it (or you catch it yourself like above). This module doesn’t include a built-in boundary component.

---

## **2.8 How do retries work, and what backoff modes exist?**

✅ **Confirmed**

`refresh(userOpts)` merges retry settings from:

* defaults: `{ attempts: 1, backoff: "exponential", baseDelayMs: 250, maxDelayMs: 2000 }`
* `opts.retry`
* `userOpts.retry`

Then it loops until attempts are exhausted, waiting with `nextDelay(...)` between tries.

Supported backoff modes:

* `"fixed"`: always `baseDelayMs`
* `"jitter"`: `baseDelayMs * (1 + Math.random())`, capped
* `"exponential"`: `baseDelayMs * 2^(attempt-1)`, capped

### Example: retry 3 times with jitter

```js
const user = resource(fetchUser, {
  retry: { attempts: 3, backoff: "jitter", baseDelayMs: 200, maxDelayMs: 1500 },
});

user.refresh().catch(console.error);
```

---

## **2.9 How does `mutate()` behave (optimistic updates / remote / rollback)?**

✅ **Confirmed (delegation)**

`resource.mutate(updaterOrValue, mopts)` is a **thin pass-through** to:

```js
cache.mutate(_keyStr, updaterOrValue, mopts);
```

…and then emits `"mutate"` as a resource event.

So the semantics depend on the cache implementation you’re using:

* If you use the default cache created by `createCache`, it implements optimistic writes, optional remote reconciliation, and rollback behaviors (as described in `create-cache.js`).

> Note
> This module **does not** reinterpret `mopts`. It forwards it. For “what options exist,” consult your cache implementation (usually `create-cache.js`).

### Example: optimistic local patch (no remote)

```js
await user.mutate((prev) => ({ ...prev, name: "Updated" }));
```

### Example: optimistic + remote (cache-dependent)

```js
await user.mutate(
  (prev) => ({ ...prev, name: "Updated" }),
  {
    remote: async (optimistic /*, prev */) => {
      const r = await fetch("/api/user", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(optimistic),
      });
      return r.json(); // cache may apply "server-wins" etc depending on conflict policy
    },
    rollbackOnError: true,
  }
);
```

---

## **2.10 What’s the difference between `subscribe()` and `on(event)`?**

✅ **Confirmed**

### `subscribe(fn)`

* Creates a reactive effect that calls `fn({ data, error, status })` whenever those signals change.
* Returns a disposer.

This is best for UI bindings where you want the “current triad.”

### `on(name, handler)`

* Registers an event handler for resource lifecycle events.
* Calls are queued via an internal **sliced, priority-aware queue** (high/normal/low lanes).

This is best for instrumentation, logging, and “edge-triggered” behavior.

#### Common emitted events (from this module)

* `"refresh"` (start)
* `"success"`
* `"error"`
* `"cancel"`
* `"mutate"`
* `"dispose"`
* `"revalidate"` (prefetch success)
* `"stale"` (synthetic when stale while ready)

> Tip
> If you need deterministic ordering and minimal overhead, prefer `subscribe()`; if you need “events over time,” prefer `on(...)`.

---

## **2.11 How do resource plugins work, and what hooks exist?**

✅ **Confirmed**

`useResourcePlugin(plugin)` registers an object in a module-level plugin set. Hooks are called in a **best-effort** way and exceptions are swallowed.

Hooks invoked by this module:

* `onResourceCreate({ key })` — when a resource is created
* `onRequestStart({ key, reason })` — before fetch begins
* `onRequestEnd({ key })` — after promise settles
* `onDispose({ key })` — when `dispose()` is called
* `onResourceEvent({ name, payload, key })` — for each resource event emission

### Example: basic logging plugin

```js
import { useResourcePlugin } from "./resource.js";

useResourcePlugin({
  onResourceCreate({ key }) {
    console.log("[resource:create]", key);
  },
  onRequestStart({ key, reason }) {
    console.log("[resource:start]", key, reason);
  },
  onRequestEnd({ key }) {
    console.log("[resource:end]", key);
  },
  onResourceEvent({ name, key, payload }) {
    console.log("[resource:event]", key, name, payload);
  },
});
```

---

## **2.12 How should SSR “dehydrate / rehydrate” be used with this module?**

✅ **Confirmed behavior, with an important limitation**

### `rehydrate(cache, snap, { revalidateOnHydrate? })`

* Calls `cache.hydrate(snap)` if the cache supports it
* Optionally schedules `cache.invalidate(() => true)` in a microtask to force revalidation after hydrate

This is the “real” hydration utility in this file.

### `dehydrate(resourceOrList, opts?)`

⚠️ **Needs careful interpretation**

This function currently:

* Creates a **new cache** via `createCache()`
* Returns `cache.serialize({ filter })` from that new instance

The code itself comments that because the resource doesn’t expose its cache, callers should dehydrate through their app-level cache instead.

> Recommended approach (production)
> Keep a reference to the cache you pass into `resource(..., { cache })`, and call `cache.serialize(...)` directly during SSR. Then use `rehydrate(cache, snap)` on the client.

---

## **2.13 Do `revalidateOnFocus` / `revalidateOnReconnect` listeners clean up automatically?**

✅ **Confirmed (implementation) + ⚠️ important gotcha**

If enabled:

* `revalidateOnFocus` attaches `visibilitychange` and `focus` listeners
* `revalidateOnReconnect` attaches an `online` listener
* Removal is registered via `onCleanup(...)` (from `effect-shim.js`)

### Gotcha: `onCleanup(...)` only runs inside a reactive owner

In the underlying reactive core, `onCleanup(fn)` is a no-op unless there is an active reactive context/owner. If there is no current owner, it returns without registering cleanup. 

That means:

* If you create the resource **inside** a managed reactive scope (component/controller lifecycle), cleanup should happen when that scope disposes.
* If you create the resource **at top level** (no owner), you may keep global listeners attached even if you later call `resource.dispose()` — because `dispose()` does not remove those listeners itself.

> Best practice
> If you enable focus/reconnect revalidation, create resources inside a lifecycle that supports `onCleanup`, or manage those listeners externally (or don’t enable those options in singleton/global resources).

---

## **2.14 Why do some options appear in types but don’t do anything at runtime?**

🧪 **Experimental / optional** (as of the code shown)

This file’s `ResourceOptions` JSDoc lists options like `transform`, `abortable`, and `revalidateOnVisibility`, but the runtime logic in `resource()`:

* does **not** call `opts.transform.serialize/deserialize` (there’s only a comment)
* always creates an abort controller when possible and doesn’t branch on `opts.abortable`
* only checks `revalidateOnFocus` and `revalidateOnReconnect` (no visibility-only option)
* for `persist`, only a boolean flag + `keyPrefix` are used when building the default cache; the `{ driver }` hint is not consumed here

This usually means one of:

* the option is reserved for a future enhancement,
* the option is handled at the cache layer (not here),
* or it’s maintained for compatibility with a broader ecosystem.

> Tip
> In production docs/usage, prefer the behaviors that are explicitly exercised by code paths in `resource()` itself: keying, caching, dedupe, retry, events, suspense throwing, and cache delegation.

---

# **3. Summary**

By design, `resource.js` favors:

* **Deterministic identity** (stable keys)
* **SWR-style cache delegation** via `createCache` and `cache.resource(...)`
* **Non-blocking observability** (queued events + plugins)
* **User-controlled semantics** (you decide how to handle Suspense throws, retries, and optimistic mutations)

---

Reply: **“Begin Chapter 13”** to continue.

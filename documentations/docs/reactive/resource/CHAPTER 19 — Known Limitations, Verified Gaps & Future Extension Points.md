# **RawNode Reactive — `resources/assets/js/reactive/libs/resource.js` Documentation**

## **CHAPTER 19 — Known Limitations, Verified Gaps & Future Extension Points**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **19.1 Purpose of This Chapter**

This chapter documents the boundaries of `resource.js` as it exists in the provided source code.

It answers:

* Which features are **fully implemented**
* Which options are **declared but currently unused**
* Which behaviors are **delegated to `createCache()`**
* Which behaviors are **best-effort**
* Which edge cases require production discipline
* Which future improvements would fit naturally without breaking the current API

This chapter is intentionally direct. A production-grade module is not only defined by what it does, but also by what it **does not claim to do**.

---

# **19.2 Stability Labels Used in This Chapter**

Throughout this chapter, features are marked with one of three labels:

| Label                      | Meaning                                                                                                                    |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| ✅ Confirmed                | The behavior is directly implemented in `resource.js`.                                                                     |
| 🧪 Experimental / optional | The option or behavior exists as a hint, compatibility field, or ecosystem placeholder, but is not fully implemented here. |
| ⚠️ Needs verification      | The behavior depends on another module or environment not fully owned by `resource.js`.                                    |

---

# **19.3 Confirmed Strengths of `resource.js`**

Before listing limitations, it is important to state what is solidly implemented.

## **19.3.1 ✅ Reactive async state**

A resource exposes stable reactive state:

```js
res.data();
res.error();
res.status();
res.isLoading();
res.isStale();
res.updatedAt();
```

These are created once per resource instance and remain stable even when `load(...)` changes the backing key.

---

## **19.3.2 ✅ Cache-backed resource binding**

The module binds each resource to the cache through:

```js
cache.resource(fetcher, { key, ttl, swr })
```

Then it mirrors the cache handle into local signals.

This is a strong design choice because it keeps cache storage centralized while giving each resource its own stable public API.

---

## **19.3.3 ✅ Refresh lifecycle**

The refresh path is implemented with:

* status transitions
* abort controller creation
* singleflight dedupe
* retry loop
* cache write-through
* success/error/settled callbacks
* resource events
* plugin hooks

The lifecycle is production-ready and predictable when used with stable keys and a shared cache.

---

## **19.3.4 ✅ Mutation delegation**

`mutate(...)` is implemented as a delegation to:

```js
cache.mutate(_keyStr, updaterOrValue, mopts)
```

This means optimistic update semantics live in the cache layer, while the resource remains a clean reactive façade.

---

## **19.3.5 ✅ Suspense-style `get()`**

When `suspense: true`, `get()` can throw a Promise until ready and throw an error if the resource is in error state.

That is a real, implemented behavior.

```js
const value = res.get(); // may throw Promise or Error
```

---

## **19.3.6 ✅ Event system and plugin bus**

The module includes:

* per-resource event listeners via `res.on(...)`
* global plugin installation via `useResourcePlugin(...)`

Both are intentionally best-effort and safe from throwing outward.

---

# **19.4 Declared but Currently Unused Options**

The `ResourceOptions` typedef includes a few fields that are not consumed by the current runtime implementation.

These should be treated as compatibility hints or future-facing extension points.

---

## **19.4.1 🧪 `abortable`**

### Declared

```js
@property {boolean} [abortable] // default true
```

### Runtime behavior

The current implementation does **not** check `opts.abortable`.

It always creates an AbortController when available:

```js
_ac = _makeAC();
```

And it always attempts to abort superseded requests:

```js
_ac && _ac.abort();
```

### Practical impact

This option currently does not disable abort behavior.

### Recommended usage

Do not rely on this:

```js
resource(fetcher, { abortable: false }); // currently ignored
```

Instead, make your fetcher decide how to handle aborts:

```js
const res = resource(async (params, { signal }) => {
  try {
    const r = await fetch("/api/data", { signal });
    return r.json();
  } catch (e) {
    if (e?.name === "AbortError") {
      // Choose your own cancellation policy.
      return undefined;
    }

    throw e;
  }
});
```

---

## **19.4.2 🧪 `transform.serialize` / `transform.deserialize`**

### Declared

```js
@property {{ serialize?:(data:any)=>any, deserialize?:(raw:any)=>any }} [transform]
```

### Runtime behavior

The current refresh path includes a comment about transform behavior, but does not apply:

* `opts.transform.serialize`
* `opts.transform.deserialize`

The successful value is written directly into the cache:

```js
cache.set(_keyStr, val, { ttl: opts.ttl | 0 });
```

### Practical impact

Transforms are currently not part of the resource runtime.

### Recommended usage

Apply transforms in the fetcher or at the cache/SSR boundary you own.

```js
const user = resource(async (id, { signal }) => {
  const r = await fetch(`/api/users/${id}`, { signal });
  const raw = await r.json();

  return {
    id: raw.id,
    name: String(raw.name || ""),
    createdAt: new Date(raw.created_at),
  };
});
```

---

## **19.4.3 🧪 `revalidateOnVisibility`**

### Declared

```js
@property {boolean} [revalidateOnVisibility]
```

### Runtime behavior

The current implementation does not read `opts.revalidateOnVisibility`.

The implemented visibility/focus behavior is under:

```js
opts.revalidateOnFocus
```

That attaches:

* `visibilitychange`
* `focus`

### Practical impact

This does nothing:

```js
resource(fetcher, {
  revalidateOnVisibility: true, // currently ignored
});
```

### Recommended usage

Use:

```js
resource(fetcher, {
  revalidateOnFocus: true,
});
```

Or manage visibility manually:

```js
function installVisibilityRefresh(res) {
  const onVisibility = () => {
    if (document.visibilityState === "visible") {
      res.refresh({ reason: "visible" }).catch(() => {});
    }
  };

  document.addEventListener("visibilitychange", onVisibility);

  return () => {
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
```

---

## **19.4.4 🧪 `persist.driver`**

### Declared

```js
persist?: boolean | {
  driver?: "idb" | "localStorage",
  keyPrefix?: string
}
```

### Runtime behavior

`resource.js` only uses:

* the truthiness of `opts.persist`
* `opts.persist.keyPrefix`

It does not forward `driver` into `createCache()`.

### Practical impact

This field is currently not honored by `resource.js`:

```js
resource(fetcher, {
  persist: {
    driver: "localStorage", // ignored by resource.js
    keyPrefix: "app",
  },
});
```

### Recommended usage

For persistence control, create the cache yourself:

```js
import { createCache } from "./create-cache.js";
import { resource } from "./resource.js";

const cache = createCache({
  persist: true,
  persistKey: "app",
});

const res = resource(fetcher, {
  cache,
  key: "profile",
});
```

---

# **19.5 Best-Effort Behaviors**

Some features are intentionally implemented as “best effort”. This is appropriate for production as long as you understand the boundaries.

---

## **19.5.1 ✅ Plugin hooks never throw outward**

Plugin calls are wrapped in `try/catch`.

This protects application behavior from instrumentation bugs.

### Benefit

A broken logger or devtool plugin cannot crash data fetching.

### Tradeoff

Plugin errors can disappear silently.

### Recommended pattern

If your plugin is important, catch and report internally:

```js
useResourcePlugin({
  onResourceEvent(payload) {
    try {
      sendMetric(payload);
    } catch (e) {
      console.warn("[resource plugin failed]", e);
    }
  },
});
```

---

## **19.5.2 ✅ Resource-local event handlers never throw outward**

Handlers registered by:

```js
res.on("success", handler)
```

are also wrapped in `try/catch`.

### Benefit

UI stability.

### Tradeoff

Mistakes in event handlers may be silent.

### Recommended pattern

During development, wrap important handlers:

```js
res.on("success", (payload) => {
  try {
    console.log("success", payload);
  } catch (e) {
    console.error("resource success handler failed", e);
  }
});
```

---

## **19.5.3 ✅ Abort fallback is no-op when `AbortController` is unavailable**

If `AbortController` is not available, the module creates a stub object:

```js
{
  abort() {},
  signal: {}
}
```

### Benefit

The module still runs in environments without `AbortController`.

### Tradeoff

Cancellation becomes symbolic only.

### Recommended pattern

In environments without AbortController, do not rely on cancellation for correctness. Use stable keys and ignore late data at the app layer if necessary.

---

# **19.6 Known Edge Cases**

These are not necessarily bugs. They are important behaviors that production code must account for.

---

## **19.6.1 `initialData` does not write into the cache**

### Behavior

`initialData` initializes the public `data` signal:

```js
const data = signal(opts.initialData !== undefined ? opts.initialData : undefined);
```

But it does not call:

```js
cache.set(...)
```

### Consequence

You can see:

```js
res.data(); // has initialData
res.peek(); // undefined
```

### Recommended pattern

Use `initialData` for UI seeding only.

Use cache hydration for true cache-backed SSR:

```js
rehydrate(cache, snapshot);
```

---

## **19.6.2 `initialData` does not set `updatedAt`**

### Behavior

`updatedAt` starts as:

```js
null
```

Even if `initialData` exists.

### Consequence

`isStale()` returns `false` until the resource observes a real cache update or successful refresh.

### Recommended pattern

If freshness matters after SSR, hydrate the cache or revalidate immediately:

```js
const res = resource(fetcher, {
  initialData: window.__USER__,
  key: "user:me",
});

res.refresh({ reason: "hydrate-refresh" }).catch(() => {});
```

---

## **19.6.3 `status()` may stay `"idle"` while `data()` exists**

This can happen with:

* `initialData`
* cache hydration
* cache updates that do not pass through the refresh lifecycle in the way your UI expects

### Recommended UI gate

Use both lifecycle and value presence:

```js
const hasData = res.data() !== undefined;
const loading = res.isLoading();

if (loading && !hasData) {
  showFullPageSpinner();
} else if (hasData) {
  render(res.data());
}
```

---

## **19.6.4 `status("stale")` is not currently used**

The typedef includes:

```js
'idle'|'loading'|'ready'|'stale'|'error'|'refreshing'
```

But the current runtime does not explicitly set:

```js
status.set("stale")
```

Instead, stale behavior is exposed through:

* `isStale()`
* `"stale"` event

### Recommended pattern

```js
if (res.isStale()) {
  showStaleBadge();
}
```

---

## **19.6.5 `dispose()` clears local handlers before emitting `"dispose"`**

The `dispose()` function clears local event handlers and then emits a `"dispose"` event.

### Consequence

A listener like this may not run:

```js
res.on("dispose", () => {
  console.log("disposed");
});
```

### Recommended pattern

Use a global plugin for disposal telemetry:

```js
useResourcePlugin({
  onDispose({ key }) {
    console.log("disposed", key);
  },
});
```

---

## **19.6.6 Resource-level focus/reconnect cleanup depends on `onCleanup()` context**

When `revalidateOnFocus` or `revalidateOnReconnect` is enabled, `resource.js` attempts to remove listeners using `onCleanup(...)`.

But `onCleanup(...)` only works when called during an active reactive execution context.

### Consequence

If the resource is created at module top-level, listener cleanup may not be registered.

### Recommended pattern

Prefer cache-level focus/reconnect behavior, or manually manage listeners.

```js
const res = resource(fetcher);

const onFocus = () => {
  res.refresh({ reason: "focus" }).catch(() => {});
};

addEventListener("focus", onFocus);

// Later:
removeEventListener("focus", onFocus);
res.dispose();
```

---

# **19.7 Cross-Cache Singleflight Caveat**

## **19.7.1 The behavior**

Singleflight dedupe is module-level and keyed only by `_keyStr`.

That means two resources can share a request even if they do **not** share the same cache.

```js
const a = resource(fetchA, { key: "same" });
const b = resource(fetchB, { key: "same" });

a.refresh();
b.refresh(); // can receive a's in-flight Promise within dedupe window
```

## **19.7.2 Why this matters**

This is efficient when resources intentionally share identity.

But it can be surprising when:

* keys collide accidentally
* resources use different fetchers
* resources use different caches
* one resource expects a different data shape

## **19.7.3 Recommended production rule**

If two resources share a key, they should also share:

* the same logical data shape
* the same cache instance
* the same fetcher semantics

Best:

```js
const cache = createCache();

const a = resource(fetchUser, {
  cache,
  key: (id = "unset") => `user:${id}`,
});

const b = resource(fetchUser, {
  cache,
  key: (id = "unset") => `user:${id}`,
});
```

Even better: use one exported domain resource.

---

# **19.8 SSR Helper Limitation**

## **19.8.1 `rehydrate()` is useful**

`rehydrate(cache, snap, opts)` is a practical helper.

It:

1. calls `cache.hydrate(snap)`
2. optionally invalidates all entries in a microtask when `revalidateOnHydrate === true`

This is production-usable when you own the cache.

---

## **19.8.2 `dehydrate()` is limited**

`dehydrate(res, opts)` cannot access the resource’s internal cache.

The implementation creates a new cache and serializes it.

### Consequence

It will usually not contain your live resource data.

### Production rule

Do this:

```js
const snap = appCache.serialize();
```

Not this:

```js
const snap = dehydrate(userResource);
```

---

# **19.9 Delegated Behaviors That Belong to `createCache()`**

`resource.js` deliberately delegates several responsibilities.

These should be documented as integration points, not as direct resource implementation.

---

## **19.9.1 ⚠️ Persistence**

`resource.js` passes persistence hints into `createCache()` only when it creates the cache.

The actual persistence behavior is owned by the cache stack.

### Production advice

If persistence matters, create the cache directly:

```js
const cache = createCache({
  persist: true,
  persistKey: "my-app",
});
```

---

## **19.9.2 ⚠️ Cross-tab synchronization**

Cross-tab behavior is not implemented in `resource.js`.

It may exist through the cache/reactive-map stack depending on how the cache is configured.

### Production advice

Use cache-level configuration and test it separately.

---

## **19.9.3 ⚠️ Offline queue**

`resource.mutate(...)` delegates to `cache.mutate(...)`.

If offline queue behavior is enabled in the cache, mutation may participate in it.

But `resource.js` itself does not implement offline queueing.

### Production advice

Configure and test offline behavior at the cache layer.

---

## **19.9.4 ⚠️ LRU and memory eviction**

`gcMaxSize` is passed as `maxSize` only when the resource creates the cache.

Actual LRU behavior is owned by the cache/reactive-map layer.

### Production advice

Use a shared cache and set `maxSize` intentionally.

---

# **19.10 Future Extension Points That Fit the Current Design**

This section does not claim these features exist today. It identifies where the current design already has natural extension slots.

---

## **19.10.1 Implementing `abortable`**

A future implementation could honor:

```js
abortable: false
```

by skipping:

* aborting previous controllers
* passing a real AbortSignal
* cancel behavior

A compatible future behavior could be:

```js
const ac = opts.abortable === false ? null : _makeAC();
```

Current users should not depend on this yet.

---

## **19.10.2 Applying `transform`**

A future version could apply:

```js
opts.transform.deserialize(raw)
opts.transform.serialize(data)
```

At boundaries such as:

* cache write
* cache read
* SSR snapshot
* hydration

A backward-compatible implementation would need to preserve current raw-value behavior unless explicitly configured.

---

## **19.10.3 Exposing cache reference safely**

A future API might expose:

```js
res.cache
```

or:

```js
res.serialize()
```

But this would change how SSR helpers work and should be designed carefully.

For now, the recommended production approach is app-owned cache references.

---

## **19.10.4 Stronger disposal of resource-level DOM listeners**

A future version could store the focus/online listener cleanup functions inside the resource instance and call them from `dispose()`.

That would make:

```js
res.dispose()
```

fully responsible for all resource-created side effects.

Current users should still manage focus/reconnect carefully.

---

## **19.10.5 First-class stale status**

A future version could set:

```js
status.set("stale")
```

But this would need careful semantics because “stale” and “ready” are not mutually exclusive in SWR-style systems.

Current best practice is to keep using:

```js
res.status()
res.isStale()
```

as separate concepts.

---

# **19.11 Production Risk Register**

Use this as a concise “what can go wrong?” table.

| Risk                     |   Severity | Cause                               | Mitigation                                           |
| ------------------------ | ---------: | ----------------------------------- | ---------------------------------------------------- |
| Wrong data rendered      |       High | Key collision                       | Use explicit param-scoped keys                       |
| Cache not shared         |     Medium | Resource-created isolated caches    | Use app-level shared cache                           |
| SSR snapshot empty       |     Medium | Using `dehydrate(resource)`         | Use `cache.serialize()`                              |
| Abort treated as error   | Low/Medium | Fetch rejects on abort              | Normalize abort in fetcher                           |
| Focus listener leak      |     Medium | `onCleanup` not active              | Avoid per-resource focus hooks or manage manually    |
| Sensitive data persisted |       High | `persist: true` on private data     | Disable persistence or clear on logout               |
| Plugin leaks payloads    |     Medium | Logging full success/error payloads | Scrub logs; trust plugins only                       |
| Event timing surprises   |        Low | Cooperative async fan-out           | Await microtasks in tests; do not assume sync events |

---

# **19.12 Recommended Hardening Defaults**

For production apps, prefer this baseline:

```js
import { createCache } from "./create-cache.js";

export const appCache = createCache({
  ttl: 30_000,
  swr: 30_000,
  maxSize: 2000,
  dedupeInterval: 250,
  persist: false,
  staleOnFocus: true,
  staleOnReconnect: true,
  schedule: {
    mode: "raf",
    sliceMs: 8,
  },
});
```

And for resources:

```js
import { resource } from "./resource.js";
import { appCache } from "./app-cache.js";

export const userResource = resource(fetchUser, {
  cache: appCache,
  key: (id = "unset") => `user:${id}`,
  ttl: 30_000,
  swr: true,
  retry: {
    attempts: 2,
    backoff: "jitter",
    baseDelayMs: 200,
    maxDelayMs: 1500,
  },
  priority: "normal",
});
```

This avoids the most common production problems:

* accidental isolated caches
* unstable keys
* unnecessary persistence
* missing abort support
* unbounded retry storms
* UI callback jank

---

# **19.13 Summary**

`resource.js` is production-capable, but it is intentionally focused.

It strongly implements:

* reactive async state,
* stable signals,
* cache binding,
* refresh lifecycle,
* dedupe,
* retry,
* abort,
* mutation delegation,
* Suspense-style reads,
* events,
* plugins,
* and hydration into a cache.

It intentionally delegates or leaves future-facing:

* persistence details,
* offline queue semantics,
* cross-tab behavior,
* transform application,
* driver selection,
* and true resource-level dehydration.

The safest production mindset is:

> Use `resource.js` as the reactive async façade, and use an app-level `createCache()` instance as the durable shared data backbone.

---

Reply: **“Begin Chapter 20”** to continue.

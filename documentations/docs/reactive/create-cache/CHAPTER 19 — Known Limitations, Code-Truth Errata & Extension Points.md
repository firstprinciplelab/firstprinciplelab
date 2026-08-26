# **RawNode Reactive — `resources/assets/js/reactive/libs/create-cache.js` Documentation**

## **CHAPTER 19 — Known Limitations, Code-Truth Errata & Extension Points**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter documents the parts of `create-cache.js` that are easy to misunderstand because the module is powerful, compact, and layered on top of other internal primitives.

This is the “read before extending” chapter.

It covers:

* Confirmed limitations in the current implementation
* Places where comments or typedefs are more ambitious than the code path
* Behaviors that are correct but surprising
* Safe extension points
* Patterns for adding missing behavior without modifying the core file
* Things you should **not** rely on as stable runtime guarantees

> Note
> This chapter is intentionally strict and code-truth focused. It does not describe future features as if they already exist.

---

# **2. Quick Limitation Summary**

| Area                                      | Status                     | What to know                                                                                     |
| ----------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------ |
| `prefetch(key)` without fetcher           | ✅ Confirmed limitation     | Rejects with `Error("no_fetcher")`; it does not reuse a previous fetcher through the public API. |
| `resource({ swr })` option                | ✅ Confirmed limitation     | `cfg.swr` is read into a local variable but not applied per-resource. Use cache-level `swr`.     |
| `persistReads` / `persistWrites` stats    | ✅ Confirmed limitation     | Signals exist, but this wrapper does not increment them based on real persistence I/O.           |
| Plugin `onPersistRead` / `onPersistWrite` | ✅ Confirmed limitation     | Declared in typedef, but not emitted by this module.                                             |
| Offline queue replay                      | 🧪 Integration-dependent   | `mutate()` enqueues `kind:"custom"` jobs, but this module does not install a dispatcher.         |
| Runtime policy changes                    | ✅ Confirmed limitation     | `cache.policy.value` is observable, not a supported dynamic configuration mechanism.             |
| `maxBytes` accounting                     | ⚠️ Best-effort             | Uses approximate size estimation; do not treat as precise memory measurement.                    |
| Object keys after SSR hydration           | ⚠️ Surprising but expected | Non-primitive keys restore through hash strings; prefer primitive keys for SSR/persistence.      |
| Focus/reconnect invalidation              | ✅ Confirmed behavior       | Invalidates all keys when enabled; can be broad and expensive for huge caches.                   |

---

# **3. Comment vs Runtime Behavior**

Some source comments describe the intended direction of the module, while the implementation is more specific. This section separates them clearly.

---

## **3.1 `prefetch()` does not reuse an omitted fetcher**

The comment says:

```js
/**
 * Prefetch/Revalidate with dedupe window. If `fetcher` not provided, will
 * reuse a previously bound fetcher or throw if none known.
 */
```

But the actual implementation does this:

```js
const run = (fetcher || (() => Promise.reject(new Error("no_fetcher"))))(ac.signal)
```

### Confirmed behavior

If you call:

```js
await cache.prefetch("user:1");
```

…it rejects with:

```txt
Error: no_fetcher
```

### Safe pattern

Always pass a fetcher:

```js
await cache.prefetch("user:1", async (signal) => {
  const res = await fetch("/api/users/1", { signal });
  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  return res.json();
});
```

### Extension pattern

If you want fetcher reuse, build a small app-level fetcher registry:

```js
import createCache from "./create-cache.js";

const cache = createCache();
const fetchers = new Map();

export function bindCacheFetcher(key, fetcher) {
  fetchers.set(key, fetcher);
}

export function prefetchKnown(key, opts) {
  const fetcher = fetchers.get(key);

  if (!fetcher) {
    return Promise.reject(new Error(`No fetcher registered for ${String(key)}`));
  }

  return cache.prefetch(key, fetcher, opts);
}

// Usage
bindCacheFetcher("user:1", (signal) =>
  fetch("/api/users/1", { signal }).then((r) => r.json())
);

await prefetchKnown("user:1");
```

This keeps `create-cache.js` unchanged while adding the behavior you want.

---

## **3.2 `resource()` accepts `swr`, but does not apply per-resource SWR**

Inside `makeResource()`:

```js
const swr = cfg.swr | 0 || policy.swr;
```

…but the local `swr` variable is not used later when writing to the cache.

The resource write path uses:

```js
rx.set(key, v, { ttl });
```

### Confirmed behavior

Per-resource `cfg.swr` is currently not applied as a per-resource storage override.

### Correct usage

Configure SWR at the cache level:

```js
const cache = createCache({
  ttl: 10_000,
  swr: 60_000,
});

const user = cache.resource(
  (signal) => fetch("/api/users/1", { signal }).then((r) => r.json()),
  {
    key: "user:1",
    ttl: 10_000,
  }
);
```

### Avoid assuming this works

```js
const user = cache.resource(fetchUser, {
  key: "user:1",
  ttl: 10_000,
  swr: 60_000, // accepted, but not applied by this wrapper
});
```

---

## **3.3 Persistence hooks are declared but not emitted**

The typedef includes:

```js
onPersistRead?: (ctx:any)=>void
onPersistWrite?: (ctx:any)=>void
```

The module also creates:

```js
const persistReads = signal(0);
const persistWrites = signal(0);
```

But it does not receive explicit persistence lifecycle events from `ReactiveMap`, and it does not call:

```js
bus.call("onPersistRead", ...)
bus.call("onPersistWrite", ...)
```

### Confirmed behavior

These hooks and counters are present as API shape / future-friendly surface, but they are not meaningful persistence telemetry in the current implementation.

### Safe pattern

If persistence observability matters, add app-level verification:

```js
const cache = createCache({
  persist: true,
  persistKey: "myapp:public:v1",
});

cache.set("health:persist", { at: Date.now() });

setTimeout(() => {
  console.log("cache health", {
    size: cache.size(),
    keys: cache.keys()(),
  });
}, 500);
```

Or instrument around your own application-level persistence assumptions.

---

# **4. Surprising but Correct Runtime Behavior**

These behaviors are not bugs, but they often surprise users.

---

## **4.1 `get()` is not a reactive read**

`cache.get(key)` is an imperative read.

It:

* reads from the underlying map
* touches LRU recency
* may trigger SWR revalidation
* updates hit statistics when value exists

But it does not make an effect re-run by itself.

### Use this for reactive UI

```js
const userSig = cache.select("user:1");

effect(() => {
  console.log(userSig());
});
```

### Not this

```js
effect(() => {
  // This reads imperatively and is not the recommended reactive binding.
  console.log(cache.get("user:1"));
});
```

> Tip
> Use `select()` for reactive data binding, `get()` for imperative cache reads.

---

## **4.2 `get()` treats `undefined` like “missing”**

If you do:

```js
cache.set("x", undefined);
```

then:

```js
cache.get("x");
```

returns `undefined`, which is indistinguishable from a miss at the wrapper level.

### Safer pattern

Use `null` for intentional emptiness:

```js
cache.set("current:user", null);

const value = cache.get("current:user");

if (value === null) {
  console.log("Known empty state");
}
```

---

## **4.3 `cache.subscribe("tag")` may match a key before it works as a tag invalidation concept**

`subscribe()` string patterns are glob matchers against `String(key)`.

This is unrelated to tag invalidation.

```js
cache.subscribe("users", cb);
```

This means:

* subscribe to keys whose string form matches `"users"`
* not “subscribe to tag users”

For tags, use invalidation:

```js
cache.invalidate("#users");
```

For subscription by tag, there is no direct public `create-cache.js` method. You can emulate it with key conventions or predicates.

---

## **4.4 `onEvict` really means “delete event” at this wrapper layer**

The plugin hook is named:

```js
onEvict
```

But it is called when `ReactiveMap` emits `"delete"`:

```js
rx.on("delete", ({ key, prev }) => {
  evictions.set(evictions() + 1);
  bus.call("onEvict", { key, prev });
});
```

That includes:

* manual `del(key)`
* clear operations
* LRU evictions
* expirations that delete an entry

### Practical interpretation

Treat `onEvict` as:

```txt
onRemovedFromCache
```

—not strictly “capacity eviction only”.

---

## **4.5 `cache.stats.evictions()` includes more than LRU evictions**

Because the wrapper increments `evictions` on every underlying `"delete"` event, this counter is broader than the name suggests.

It may count removals caused by:

* `cache.del(key)`
* `cache.clear()`
* expiration paths
* capacity eviction

### Safer naming in your app

If you display this stat in a dashboard, label it:

```txt
Removed entries
```

instead of:

```txt
LRU evictions
```

---

# **5. Extension Points You Can Safely Use**

The best extension points are public, stable, and already documented.

---

## **5.1 Custom `hash()` and `keyEq()`**

Use this when your key model needs identity semantics different from the default structural hashing.

```js
const cache = createCache({
  hash(key) {
    if (typeof key === "string") return `s:${key}`;

    if (key && typeof key === "object" && key.kind && key.id) {
      return `${key.kind}:${key.id}`;
    }

    return `fallback:${String(key)}`;
  },

  keyEq(a, b) {
    if (a === b) return true;

    if (a && b && typeof a === "object" && typeof b === "object") {
      return a.kind === b.kind && a.id === b.id;
    }

    return false;
  },
});
```

### Use this for

* object key support
* better performance than deep structural hashing
* predictable SSR/persistence behavior

---

## **5.2 Plugins for observability**

Plugins are safe for:

* logging
* metrics
* tracing
* measuring fetch durations
* counting hits/misses
* error reporting

```js
const metricsPlugin = {
  name: "metrics",

  onHit({ key }) {
    console.log("[hit]", key);
  },

  onMiss({ key }) {
    console.log("[miss]", key);
  },

  onFetchEnd({ key, durationMs }) {
    console.log("[fetch]", key, durationMs);
  },

  onError(err, ctx) {
    console.warn("[cache error]", ctx, err);
  },
};

const cache = createCache({
  plugins: [metricsPlugin],
});
```

### Do not use plugins for

* canceling cache operations
* enforcing security policy
* transforming stored values

The plugin bus is observational. Returning `false` only stops later plugins for that hook; it does not cancel the cache operation.

---

## **5.3 `subscribe()` for local event-driven integrations**

Use `subscribe()` when you want cache events to trigger app behavior.

```js
const off = cache.subscribe("user:*", (event) => {
  if (event.type === "set" || event.type === "update") {
    console.log("user changed", event.key);
  }
});
```

### Good uses

* route-level refresh indicators
* debug overlays
* syncing cache changes into a view model
* analytics around key families

### Avoid

* heavy work in every event
* global `subscribe(() => true)` in production without throttling
* subscribing to object keys with glob strings

---

## **5.4 `serialize({ filter })` for custom SSR boundaries**

The `filter` callback is the official way to control what enters an SSR snapshot.

```js
const snap = cache.serialize({
  filter(key) {
    return typeof key === "string" && key.startsWith("public:");
  },
});
```

This is safer than serializing everything.

---

# **6. Extension Points That Require Extra Care**

These are possible, but require discipline.

---

## **6.1 Offline queue replay**

`offline.queue: true` creates an internal queue and `mutate()` enqueues custom jobs, but the queue is not exposed by the returned cache object.

That means this module alone does not provide a convenient place to install an `onCustomDispatch` handler.

### Safer app-level approach

Use `mutate()` for optimistic local cache state, and maintain your own explicit outbox if you need guaranteed replay.

```js
const outbox = [];

async function optimisticUpdateUser(id, patch) {
  const key = `user:${id}`;

  outbox.push({
    type: "user:update",
    id,
    patch,
    createdAt: Date.now(),
  });

  return cache.mutate(
    key,
    (prev) => ({ ...(prev || {}), ...patch }),
    {
      rollbackOnError: false,
      conflict: "client-wins",
    }
  );
}
```

Then replay your outbox with application-specific network logic.

> Warning
> Do not assume the cache’s internal offline queue will call your `remote()` function later after a page reload. Functions are not serializable, and this wrapper does not expose queue dispatch setup.

---

## **6.2 Dynamic policy mutation**

The cache exposes:

```js
cache.policy.value
```

This is a signal containing the effective policy snapshot.

But changing it does not reconfigure:

* ReactiveMap TTL
* SWR
* scheduler
* maxSize
* persistence
* broadcast
* dedupe interval

### Avoid this

```js
cache.policy.value.set({
  ...cache.policy.value(),
  ttl: 1_000,
});
```

This changes the displayed policy signal only.

### Do this instead

Create a new cache instance with the new policy:

```js
const nextCache = createCache({
  ttl: 1_000,
  swr: 10_000,
});
```

If needed, migrate serializable data:

```js
nextCache.hydrate(oldCache.serialize());
```

---

# **7. Safe Wrapper Patterns**

If you need behavior beyond the core API, prefer wrapping the cache rather than editing `create-cache.js`.

---

## **7.1 Cache wrapper with registered fetchers**

```js
export function createFetchRegistryCache(cache) {
  const fetchers = new Map();

  return {
    cache,

    register(key, fetcher) {
      fetchers.set(key, fetcher);
      return () => fetchers.delete(key);
    },

    prefetch(key, opts) {
      const fetcher = fetchers.get(key);

      if (!fetcher) {
        return Promise.reject(new Error(`No fetcher registered for ${String(key)}`));
      }

      return cache.prefetch(key, fetcher, opts);
    },

    get(key) {
      return cache.get(key);
    },

    select(key) {
      return cache.select(key);
    },
  };
}
```

Usage:

```js
const wrapped = createFetchRegistryCache(createCache());

wrapped.register("user:1", (signal) =>
  fetch("/api/users/1", { signal }).then((r) => r.json())
);

await wrapped.prefetch("user:1");
```

---

## **7.2 Cache wrapper with safe SSR filtering**

```js
export function createSsrSafeCache(cache, allowKey) {
  return {
    cache,

    serializeForClient() {
      return cache.serialize({
        filter(key, value, meta) {
          return allowKey(key, value, meta);
        },
      });
    },

    hydrateFromClientSnapshot(snapshot) {
      cache.hydrate(snapshot);
    },
  };
}
```

Usage:

```js
const ssrCache = createSsrSafeCache(publicCache, (key) => {
  return typeof key === "string" && key.startsWith("public:");
});

const snap = ssrCache.serializeForClient();
```

---

## **7.3 Cache wrapper with domain invalidation**

```js
export function createDomainCache(cache) {
  return {
    cache,

    invalidateUsers() {
      cache.invalidate("#users");
      cache.invalidate((key) => String(key).startsWith("user:"));
    },

    invalidatePosts() {
      cache.invalidate("#posts");
      cache.invalidate((key) => String(key).startsWith("post:"));
    },
  };
}
```

This keeps invalidation policy consistent across controllers/routes.

---

# **8. What Not to Extend**

Avoid depending on internal closure variables.

These are private:

* `policy`
* `rx`
* `meta`
* `dedupe`
* `oq`
* `bus`

They are not exposed, not stable, and not safe to monkey-patch.

## **8.1 Avoid reaching into implementation assumptions**

Do not rely on:

* exact internal `meta` shape
* dedupe map internals
* offline queue instance access
* ReactiveMap private store
* event ordering beyond documented public hooks

Use public surfaces:

* `stats`
* `policy.value`
* `subscribe()`
* `serialize()`
* `hydrate()`
* `select()`
* `resource()`

---

# **9. Future-Proofing Recommendations**

If the module evolves, these practices will keep your app safe.

## **9.1 Prefer primitive string keys**

This helps with:

* persistence
* SSR
* debugging
* subscription matching
* migration
* avoiding object equality surprises

## **9.2 Use namespaced tags**

Use:

```txt
#users
#user:1
tag:posts
```

Avoid bare tags that might collide with real keys.

## **9.3 Keep plugins observational**

Plugins should measure and report, not mutate app state aggressively.

## **9.4 Treat persistence as public browser storage**

Anything persisted can be inspected by browser tooling or same-origin JavaScript.

## **9.5 Keep cache instances domain-specific**

Separate caches are easier to reason about than one mega-cache.

---

# **10. Final Summary**

`create-cache.js` is production-ready, but its power comes from composition:

* It delegates storage semantics to `ReactiveMap`.
* It adds ergonomic wrappers for prefetch, resource, mutation, SSR, plugins, and stats.
* It intentionally keeps internals private.
* It exposes enough public hooks to integrate cleanly without monkey-patching.

The safest way to extend it is to build small wrappers around the public API:

* fetcher registries
* SSR-safe serializers
* domain invalidation helpers
* telemetry plugins
* key factories

That keeps your app upgrade-friendly while preserving the module’s zero-dependency, reactive-first design.

---

Reply: **“Begin Chapter 20”** to continue.

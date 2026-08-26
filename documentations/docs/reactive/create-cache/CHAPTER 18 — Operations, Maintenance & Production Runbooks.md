# **RawNode Reactive — `resources/assets/js/reactive/libs/create-cache.js` Documentation**

## **CHAPTER 18 — Operations, Maintenance & Production Runbooks**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter is a production operations guide for teams running `createCache()` in real applications.

It focuses on what happens **after** the cache is implemented:

* How to maintain cache namespaces over time
* How to invalidate persisted data safely
* How to handle schema changes
* How to debug production incidents
* How to monitor hit/miss behavior
* How to respond to bad cache state
* How to create repeatable runbooks for deployment, rollback, and recovery

This chapter does **not** introduce new APIs. Everything here uses the public cache facade already documented:

```js
cache.get()
cache.peek()
cache.set()
cache.del()
cache.invalidate()
cache.clear()
cache.prefetch()
cache.resource()
cache.serialize()
cache.hydrate()
cache.subscribe()
cache.stats
cache.policy.value
```

---

# **2. Production Cache Ownership Model**

A cache becomes production infrastructure once it is shared across views, routes, tabs, or reloads.

That means it needs ownership.

## **2.1 Recommended ownership questions**

Before shipping a cache instance, answer:

* Who owns the key namespace?
* Is the cache persisted?
* Is the cache broadcast across tabs?
* What data is safe to serialize?
* What data is safe to persist?
* What invalidates the cache?
* What happens when the cache contains old schema data?
* What metrics indicate the cache is unhealthy?

These questions matter because `createCache()` can outlive a single component render, especially when:

* `persist: true`
* `broadcast: true`
* SSR hydration is used
* global app-level cache modules are imported across routes

---

# **3. Namespace Strategy**

The most important production maintenance rule is simple:

> **Version your persisted cache namespace.**

`persistKey` is the logical namespace used by the cache when persistence is enabled.

```js
const cache = createCache({
  persist: true,
  persistKey: "myapp:public-cache:v1",
});
```

When your cached value shapes change incompatibly, bump the namespace:

```js
const cache = createCache({
  persist: true,
  persistKey: "myapp:public-cache:v2",
});
```

## **3.1 Why versioning works**

Because persisted snapshots are stored under the configured namespace, changing `persistKey` naturally separates old data from new data.

This is the safest migration strategy when:

* response shapes changed
* cache keys changed
* tags changed
* SSR snapshot structure changed
* old cached values would break new UI code

## **3.2 Recommended namespace format**

Use a consistent convention:

```txt
<app>:<domain>:<environment>:v<schemaVersion>
```

Examples:

```txt
rawnode:public-cache:prod:v1
rawnode:public-cache:staging:v1
rawnode:user-cache:prod:v3
rawnode:catalog-cache:prod:v2
```

## **3.3 Do not share namespaces between unrelated caches**

Avoid this:

```js
createCache({ persist: true, persistKey: "rnr-cache" });
createCache({ persist: true, persistKey: "rnr-cache" });
```

Prefer this:

```js
export const pageCache = createCache({
  persist: true,
  persistKey: "myapp:pages:v1",
});

export const catalogCache = createCache({
  persist: true,
  persistKey: "myapp:catalog:v1",
});
```

> Tip
> The default `persistKey` is `"rnr-cache"`. In production, always set an explicit `persistKey` when `persist: true`.

---

# **4. Deployment Runbook**

Use this runbook whenever you deploy a version that changes cache behavior.

## **4.1 Pre-deployment checklist**

Before deployment:

* Confirm all persisted caches have explicit `persistKey`.
* Confirm schema-breaking changes bump `persistKey`.
* Confirm private caches have `persist: false`.
* Confirm SSR serialization uses `serialize({ filter })`.
* Confirm inline JSON is escaped before embedding in HTML.
* Confirm route/page data uses stable primitive keys.
* Confirm tag names do not collide with real keys.
* Confirm mutation conflict policy is explicit.

## **4.2 Deployment-safe cache configuration**

```js
const publicCache = createCache({
  ttl: 30_000,
  swr: 120_000,

  persist: true,
  persistKey: "myapp:public-cache:prod:v2",

  broadcast: true,

  maxSize: 2_000,
  dedupeInterval: 250,

  schedule: {
    mode: "idle",
    sliceMs: 10,
  },

  onError(err, ctx) {
    console.error("[public-cache]", {
      phase: ctx && ctx.phase,
      message: String(err && err.message ? err.message : err),
    });
  },
});
```

## **4.3 Post-deployment checks**

After deployment, verify:

```js
console.log(publicCache.policy.value());
console.log({
  size: publicCache.size(),
  keys: publicCache.keys()(),
  hits: publicCache.stats.hits(),
  misses: publicCache.stats.misses(),
  inflight: publicCache.stats.inflight(),
});
```

Expected:

* Policy matches intended production values.
* `inflight()` eventually returns to `0`.
* `misses()` may rise briefly after a namespace bump.
* `hits()` should increase as users revisit cached routes/data.
* `size()` should remain within expected bounds.

---

# **5. Rollback Runbook**

A rollback can be tricky when cache schema changed.

## **5.1 Safe rollback strategy**

If version `v2` deployed with:

```js
persistKey: "myapp:public-cache:prod:v2"
```

…and you rollback to code expecting `v1`, make sure the rolled-back code uses:

```js
persistKey: "myapp:public-cache:prod:v1"
```

This avoids the old code accidentally reading `v2` data.

## **5.2 Emergency rollback strategy**

If the persisted cache is suspected to be broken, disable persistence temporarily:

```js
const cache = createCache({
  ttl: 30_000,
  swr: 120_000,

  persist: false,
  broadcast: false,

  staleOnFocus: true,
  staleOnReconnect: true,
});
```

This forces the app to rebuild cache state from live reads and prefetches.

> Note
> `cache.clear()` clears the current cache instance’s memory state. With persistence enabled, the underlying map may persist the cleared state later, but `clear()` is not a general-purpose storage administration API for deleting every old namespace.

---

# **6. Incident Response Runbooks**

## **6.1 Incident: users see stale or wrong data**

### Symptoms

* UI shows outdated values
* User updates do not appear
* Data from old deployment appears after reload

### Likely causes

* `ttl` / `swr` too long
* stale persisted data
* missing invalidation after mutation
* key collision or key schema mismatch
* fetcher not bound for SWR revalidation

### Immediate mitigation

Disable persistence and shorten freshness windows:

```js
const cache = createCache({
  ttl: 5_000,
  swr: 10_000,
  persist: false,
  broadcast: false,
});
```

Or bump namespace:

```js
const cache = createCache({
  persist: true,
  persistKey: "myapp:public-cache:prod:v3",
});
```

### Permanent fix

* Version `persistKey` on schema changes.
* Add explicit invalidation after mutations.
* Use stable key factories.
* Use `resource()` for data that must revalidate through SWR.

---

## **6.2 Incident: cache grows too large**

### Symptoms

* Memory usage increases over time
* `cache.size()` grows unexpectedly
* `cache.stats.bytes()` grows unexpectedly
* browser becomes sluggish

### Likely causes

* `maxSize` too high
* keys are too granular
* values are too large
* `maxBytes` not configured
* no cleanup strategy for one-off keys

### Immediate mitigation

```js
cache.clear("all");
```

Or deploy a stricter cache policy:

```js
const cache = createCache({
  maxSize: 500,
  maxBytes: 4 * 1024 * 1024,
  ttl: 30_000,
  swr: 60_000,
});
```

### Permanent fix

* Reduce `maxSize`.
* Cache smaller value shapes.
* Avoid caching full raw API payloads if the UI only needs summaries.
* Use tags and invalidation for domains that change frequently.

---

## **6.3 Incident: repeated network requests**

### Symptoms

* Many duplicate API calls
* `stats.inflight()` spikes
* route transitions feel noisy

### Likely causes

* `dedupeInterval` too short
* keys differ slightly between requests
* object keys hash differently due to shape changes
* components call different fetch paths for same data

### Immediate mitigation

Increase the dedupe window:

```js
const cache = createCache({
  dedupeInterval: 500,
});
```

### Permanent fix

Centralize prefetch logic:

```js
export function preloadUser(id) {
  return cache.prefetch(
    `user:${id}`,
    (signal) => fetch(`/api/users/${id}`, { signal }).then((r) => r.json()),
    { reason: "preload-user" }
  );
}
```

Then ensure all callers use `preloadUser(id)` instead of creating ad hoc requests.

---

## **6.4 Incident: cross-tab updates leak private data**

### Symptoms

* Private data appears in another tab
* Broadcast events carry values that should be local-only
* persisted private values appear in DevTools storage

### Likely causes

* `broadcast: true` used on a private cache
* `persist: true` used for user-private data
* public and private data mixed in one cache instance

### Immediate mitigation

Disable persistence and broadcast for private cache:

```js
const privateCache = createCache({
  persist: false,
  broadcast: false,
});
```

### Permanent fix

Use separate cache instances:

```js
export const publicCache = createCache({
  persist: true,
  broadcast: true,
  persistKey: "myapp:public:v1",
});

export const privateCache = createCache({
  persist: false,
  broadcast: false,
});
```

---

# **7. Observability Runbook**

You can observe the cache without private internals.

## **7.1 Basic runtime health snapshot**

```js
function cacheHealth(cache) {
  return {
    policy: cache.policy.value(),

    size: cache.size(),
    keys: cache.keys()(),

    stats: {
      hits: cache.stats.hits(),
      misses: cache.stats.misses(),
      sets: cache.stats.sets(),
      updates: cache.stats.updates(),
      evictions: cache.stats.evictions(),
      expirations: cache.stats.expirations(),
      revalidations: cache.stats.revalidations(),
      inflight: cache.stats.inflight(),
      bytes: cache.stats.bytes(),
    },
  };
}

console.log(cacheHealth(cache));
```

## **7.2 Watch suspicious event flow**

```js
const stop = cache.subscribe(() => true, (event) => {
  console.log("[cache:event]", event);
});

// later
stop();
```

## **7.3 Track hit rate**

```js
function hitRate(cache) {
  const hits = cache.stats.hits();
  const misses = cache.stats.misses();
  const total = hits + misses;

  return total ? hits / total : 0;
}
```

Use hit rate as a directional signal, not an absolute truth.

A low hit rate might be fine when:

* cache was just cold-started
* namespace was bumped
* user is exploring fresh pages

A low hit rate is suspicious when:

* users repeatedly visit the same data
* route prefetch is expected
* persisted cache should be warm

---

# **8. Maintenance Patterns**

## **8.1 Scheduled in-app cleanup**

For long-lived pages, you may want occasional cleanup.

```js
const CLEANUP_INTERVAL = 60_000;

const timer = setInterval(() => {
  cache.clear("expired");
}, CLEANUP_INTERVAL);

// Call this when your app shell is destroyed.
function stopCleanup() {
  clearInterval(timer);
}
```

> Note
> The underlying `ReactiveMap` already has a TTL sweeper. Manual cleanup is optional and should not run too frequently.

---

## **8.2 Domain-specific invalidation**

Instead of clearing everything, invalidate by domain.

```js
function invalidateUsers() {
  cache.invalidate((key) => String(key).startsWith("user:"));
  cache.invalidate("#users");
}
```

## **8.3 Clear volatile domains after route leave**

```js
function leaveSearchPage() {
  cache.invalidate((key) => String(key).startsWith("search:"));
}
```

This keeps stable data warm while allowing noisy domains to refresh.

---

# **9. Operational Defaults by Environment**

## **9.1 Local development**

```js
const cache = createCache({
  ttl: 5_000,
  swr: 10_000,
  persist: false,
  broadcast: false,
  dedupeInterval: 100,
  maxSize: 300,

  plugins: [
    {
      name: "dev-log",
      onHit: ({ key }) => console.log("[hit]", key),
      onMiss: ({ key }) => console.log("[miss]", key),
      onError: (err, ctx) => console.warn("[cache:error]", ctx, err),
    },
  ],
});
```

### Why

* Easy to inspect
* No persistent stale state during development
* Short TTL makes refresh behavior visible

---

## **9.2 Staging**

```js
const cache = createCache({
  ttl: 15_000,
  swr: 60_000,
  persist: true,
  persistKey: "myapp:public-cache:staging:v1",
  broadcast: true,
  maxSize: 1_000,
  schedule: { mode: "idle", sliceMs: 10 },
});
```

### Why

* Closer to production
* Uses separate namespace from production
* Allows persistence/cross-tab QA

---

## **9.3 Production**

```js
const cache = createCache({
  ttl: 30_000,
  swr: 120_000,
  persist: true,
  persistKey: "myapp:public-cache:prod:v1",
  broadcast: true,
  maxSize: 2_000,
  maxBytes: 8 * 1024 * 1024,
  dedupeInterval: 250,
  schedule: { mode: "idle", sliceMs: 10 },

  onError(err, ctx) {
    console.error("[cache]", {
      phase: ctx && ctx.phase,
      message: String(err && err.message ? err.message : err),
    });
  },
});
```

---

# **10. Operational Anti-Patterns**

## **10.1 Using one global cache for everything**

Avoid mixing:

* public API data
* private user-specific data
* SSR snapshots
* persisted values
* volatile form state

Use separate caches with explicit policies.

---

## **10.2 Persisting private data**

Avoid:

```js
const cache = createCache({
  persist: true,
});

cache.set("session", { token: "secret" });
```

Prefer:

```js
const privateCache = createCache({
  persist: false,
  broadcast: false,
});
```

---

## **10.3 Clearing everything after every mutation**

Avoid:

```js
cache.clear();
```

after every save.

Prefer targeted invalidation:

```js
cache.invalidate("#user:1");
cache.invalidate("#users:list");
```

---

## **10.4 Relying on object keys for persisted cache entries**

Avoid:

```js
cache.set({ type: "user", id: 1 }, value);
```

for persisted/SSR cache state.

Prefer:

```js
cache.set("user:1", value);
```

---

# **11. Production Readiness Checklist**

Before considering a cache integration production-ready:

## **11.1 Namespaces**

* [ ] Every persisted cache has an explicit `persistKey`.
* [ ] `persistKey` includes app/domain/environment/version.
* [ ] Schema-breaking changes bump the version.

## **11.2 Data safety**

* [ ] Private data uses `persist: false`.
* [ ] Private data uses `broadcast: false`.
* [ ] SSR snapshots filter keys.
* [ ] Inline snapshot JSON is escaped.

## **11.3 Freshness**

* [ ] `ttl` is intentional.
* [ ] `swr` is intentional.
* [ ] `staleOnFocus` is intentional.
* [ ] `staleOnReconnect` is intentional.
* [ ] Fetchers are bound for data that should revalidate.

## **11.4 Performance**

* [ ] `maxSize` is bounded.
* [ ] `maxBytes` is treated as approximate.
* [ ] High-throughput keys use primitive strings.
* [ ] Large hydration workloads use `schedule.mode: "idle"` or `"raf"`.

## **11.5 Observability**

* [ ] `onError` is configured.
* [ ] Sensitive values are not logged.
* [ ] Hit/miss/inflight stats are inspected during QA.
* [ ] Debug subscriptions are removed or disabled in production.

---

# **12. Summary**

Production use of `createCache()` is mostly about discipline:

* version persisted namespaces
* split public and private data
* centralize key creation
* use targeted invalidation
* monitor cache health
* use SSR snapshots carefully
* treat persistence and broadcast as opt-in exposure surfaces

With these operational practices, `createCache.js` becomes a stable and maintainable data-layer primitive instead of an invisible source of stale state.

---

Reply: **“Begin Chapter 19”** to continue.

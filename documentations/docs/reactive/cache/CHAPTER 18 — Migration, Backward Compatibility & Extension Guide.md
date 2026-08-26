# **RawNode Reactive Cache — `resources/assets/js/reactive/libs/cache.js` Documentation**

## **CHAPTER 18 — Migration, Backward Compatibility & Extension Guide**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter explains how to adopt `cache.js` in existing RawNode Reactive codebases, migrate older cache usage safely, and extend the module without breaking its confirmed contracts.

It focuses on:

* Backward-compatible re-exports
* Legacy naming compatibility
* Migration from low-level cache usage to the public facade
* Migration from ad-hoc persistence to `snapshot()` / `hydrate()`
* Migration from manual invalidation loops to cooperative bulk APIs
* Safe extension patterns using plugins, adapters, and independent cache instances

> Note
> This chapter does not introduce new APIs. It documents how to use the existing API surface in a maintainable way.

---

# **2. Migration Philosophy**

`cache.js` is designed as the **public entry point** for RawNode Reactive caching.

The migration goal is not “rewrite everything.” The goal is:

1. Move application code toward the **stable facade** where possible.
2. Keep lower-level APIs available for advanced cases.
3. Preserve old imports through re-exports.
4. Make cache behavior explicit through policy, namespaces, and adapters.

In practice:

```js
// Preferred app-level import
import {
  configureDefaultCache,
  get,
  set,
  prefetch,
  mutate,
  invalidate,
  withNamespace,
} from "./cache.js";
```

Instead of scattering imports across:

```js
import { createCache } from "./create-cache.js";
import { createReactiveMap } from "./reactive-map.js";
import { createIDBDriver } from "./storage.js";
```

Those lower-level modules remain useful, but `cache.js` gives your app one consistent public surface.

---

# **3. Backward-Compatible Re-Exports**

`cache.js` intentionally re-exports several APIs from related modules so existing code can keep importing from the cache entrypoint.

## **3.1 Storage / IndexedDB re-exports**

```js
export {
  idbPersistence,
  configureIDBScheduler,
  estimateIDBUsage,
  compactIDB,
  sweepExpired,
  listIDBKeys,
  exportIDBSnapshot,
  importIDBSnapshot,
  onIDBBroadcast,
  createIDBDriver
} from "./storage.js";
```

These exports are useful when migrating old persistence code.

### Example: legacy IDB driver still works

```js
import { createIDBDriver } from "./cache.js";

const driver = createIDBDriver({
  dbName: "rnr-cache",
  storeName: "reactiveMap",
});

await driver.save("snapshot", { hello: "world" });
const snap = await driver.load("snapshot");
```

## **3.2 Resource re-exports**

```js
export { rehydrate, useResourcePlugin } from "./resource.js";
```

`cache.js` also exports:

```js
export const createResource = _resource;
export const resource = _resource;
```

So both of these are valid:

```js
import { resource } from "./cache.js";
import { createResource } from "./cache.js";
```

They point to the same resource constructor.

## **3.3 Utility re-exports**

```js
export {
  createObserverBus,
  createReactiveMap,
  createOfflineQueue,
  createCacheObserver
};
```

These are advanced utilities. They are exposed for convenience and backwards compatibility, but they are not required for normal app-level cache usage.

---

# **4. Migration Path: From Manual Cache Instance to Default Facade**

Older code may create its own cache instance directly:

```js
import { createCache } from "./create-cache.js";

const cache = createCache({ ttl: 30_000 });

cache.set("user:1", { id: 1 });
console.log(cache.get("user:1"));
```

You can migrate app-wide usage to the default facade:

```js
import {
  configureDefaultCache,
  set,
  get,
} from "./cache.js";

configureDefaultCache({ ttl: 30_000 });

set("user:1", { id: 1 });
console.log(get("user:1"));
```

## **4.1 When this migration is safe**

Use the facade when:

* The cache is application-wide.
* You do not need a custom persistence key per instance.
* You want shared plugin hooks.
* You want shared event bus instrumentation.
* You want namespace facades.

## **4.2 When not to migrate**

Keep `createCache()` when:

* You need multiple isolated caches.
* You need different persistence keys per cache.
* You need different focus/reconnect behavior.
* You need to avoid default-cache observer wrapping.
* You are writing a reusable library that should not mutate global singleton state.

```js
import { createCache } from "./cache.js";

export function createWidgetCache() {
  return createCache({
    ttl: 10_000,
    swr: 2_000,
    persist: false,
    broadcast: false,
  });
}
```

---

# **5. Migration Path: From Raw Keys to Namespaced Facades**

Older application code often uses manually prefixed keys:

```js
set("users:42", user);
set("users:43", otherUser);
invalidate("users:42");
```

A namespaced facade makes this more consistent:

```js
import { withNamespace } from "./cache.js";

const users = withNamespace("users");

users.set("42", user);
users.set("43", otherUser);
users.invalidate("42");
```

Internally, keys become:

```txt
users::42
users::43
```

## **5.1 Migration rule**

Use namespace names as broad domains:

* `auth`
* `users`
* `posts`
* `route`
* `settings`
* `feed`
* `scroll`

Use local keys inside the namespace:

```js
const auth = withNamespace("auth");

auth.set("session", session);
auth.set("csrf", token);
auth.invalidate("session");
```

## **5.2 Avoid double-prefixing**

Do not do this:

```js
const users = withNamespace("users");

// Avoid: creates users::users:42
users.set("users:42", user);
```

Prefer:

```js
users.set("42", user);
```

---

# **6. Migration Path: From Manual Fetch Memoization to `prefetch()`**

Older code may memoize fetches manually:

```js
const cache = new Map();

async function loadUser(id) {
  if (cache.has(id)) return cache.get(id);

  const res = await fetch(`/api/users/${id}`);
  const user = await res.json();

  cache.set(id, user);
  return user;
}
```

Replace this with `prefetch()`:

```js
import { withNamespace } from "./cache.js";

const users = withNamespace("users");

async function loadUser(id) {
  return users.prefetch(
    id,
    async (signal) => {
      const res = await fetch(`/api/users/${id}`, { signal });
      if (!res.ok) throw new Error(`user_${res.status}`);
      return res.json();
    },
    {
      ttl: 30_000,
      reason: "load-user",
    }
  );
}
```

## **6.1 Benefits of migrating**

`prefetch()` gives you:

* in-flight dedupe through the underlying cache
* TTL-aware writes
* plugin hooks
* event bus events
* consistent cache keys
* optional SWR integration through the underlying engine

---

# **7. Migration Path: From Manual Update Logic to `mutate()`**

Older code may update cache manually:

```js
const prev = get("counter") || 0;
set("counter", prev + 1);
```

Use `mutate()` instead:

```js
import { mutate } from "./cache.js";

await mutate("counter", (prev) => (prev || 0) + 1);
```

## **7.1 Migration with remote reconciliation**

Manual pattern:

```js
const prev = get("profile");
const optimistic = { ...prev, name: "New Name" };

set("profile", optimistic);

try {
  const saved = await saveProfile(optimistic);
  set("profile", saved);
} catch (e) {
  set("profile", prev);
}
```

Migrated pattern:

```js
import { mutate } from "./cache.js";

await mutate(
  "profile",
  (prev) => ({ ...prev, name: "New Name" }),
  {
    remote: async (optimistic, prev) => {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(optimistic),
      });

      if (!res.ok) throw new Error(`profile_${res.status}`);
      return res.json();
    },
    conflict: "server-wins",
    rollbackOnError: true,
  }
);
```

## **7.2 Migration caveat**

`mutate()` delegates advanced behavior to the underlying cache engine. If you need custom retry queues, custom idempotency, or advanced transport control, use `createOfflineQueue()` explicitly and reconcile results back into the cache.

---

# **8. Migration Path: From Manual Invalidation Loops to `invalidateMany()`**

Older code may invalidate like this:

```js
for (const key of keys) {
  invalidate(key);
}
```

This works, but it can block the main thread for large lists.

Use `invalidateMany()`:

```js
import {
  configureScheduler,
  invalidateMany,
} from "./cache.js";

configureScheduler({
  mode: "idle",
  sliceMs: 8,
  maxOpsPerTick: 500,
});

await invalidateMany({ keys });
```

## **8.1 Add tags where possible**

Instead of remembering every key:

```js
await invalidateMany({
  keys: ["post:1", "post:2", "post:3"],
});
```

Prefer tagging at write time:

```js
set("post:1", post1, { tags: ["posts"] });
set("post:2", post2, { tags: ["posts"] });

invalidateTag("posts");
```

> Warning
> Applying tags later with `tag()` rewrites entries and resets TTL. Prefer passing tags in `set(..., { tags })` when possible.

---

# **9. Migration Path: From Ad-Hoc Persistence to Snapshot/Hydrate**

Older code may persist raw cache data manually:

```js
localStorage.setItem("cache", JSON.stringify(myCacheObject));
```

This bypasses the cache engine’s snapshot format and can break hydration.

Use `snapshot()` and `hydrate()`:

```js
import {
  registerPersistenceAdapter,
  snapshot,
  hydrate,
} from "./cache.js";

registerPersistenceAdapter({
  save(key, snap) {
    localStorage.setItem(key, JSON.stringify(snap));
  },
  load(key) {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  },
});

const KEY = "my-app:cache:v1";

snapshot({ persistKey: KEY });

await hydrate(null, { persistKey: KEY });
```

## **9.1 Migration caveat**

The snapshot format is cache-engine-specific. It is safer to treat it as an opaque payload:

```js
// Good:
const snap = snapshot();
await hydrate(snap);

// Avoid:
const snap = snapshot();
snap.entries.push(/* manually crafted row */);
await hydrate(snap);
```

---

# **10. Migration Path: From Manual Pub/Sub to Event Bus or Plugins**

Older code may scatter logging inside application functions:

```js
set("user:1", user);
console.log("cached user:1");
```

Use the facade event bus:

```js
import { on } from "./cache.js";

const off = on("write", ({ key }) => {
  console.debug("[cache write]", key);
});
```

Or use plugins:

```js
import { useCachePlugin } from "./cache.js";

const dispose = useCachePlugin({
  onRead({ key, hit }) {
    console.debug("[cache read]", { key, hit });
  },
  onWrite({ key }) {
    console.debug("[cache write]", { key });
  },
  onInvalidate({ matcher, count }) {
    console.debug("[cache invalidate]", { matcher, count });
  },
});
```

## **10.1 Which one should you choose?**

| Need                                | Prefer                                               |
| ----------------------------------- | ---------------------------------------------------- |
| Simple app-level event logging      | `on()` event bus                                     |
| Cache lifecycle instrumentation     | `useCachePlugin()`                                   |
| Derived values / selector debugging | `subscribe(selector, cb)` or `createCacheObserver()` |
| Low-level engine metrics            | `getDefaultCache().stats`                            |

---

# **11. Migration Path: From Custom Cross-Tab Logic to Adapters**

Older code may use its own `BroadcastChannel` invalidation layer:

```js
const bc = new BroadcastChannel("app");
bc.postMessage({ type: "invalidate", key: "user:1" });
```

You can wrap that into `registerCrossTabAdapter()`:

```js
import {
  registerCrossTabAdapter,
  invalidate,
} from "./cache.js";

const bc = new BroadcastChannel("app-cache");
const INSTANCE = Math.random().toString(36).slice(2);

registerCrossTabAdapter({
  publish(msg) {
    bc.postMessage({
      ...msg,
      _from: INSTANCE,
    });
  },
  subscribe(fn) {
    const handler = (event) => {
      const msg = event.data;
      if (!msg || msg._from === INSTANCE) return;
      fn(msg);
    };

    bc.addEventListener("message", handler);

    return () => {
      bc.removeEventListener("message", handler);
    };
  },
});

invalidate("user:1");
```

## **11.1 Migration caveat**

The facade publishes invalidation messages like:

```js
{ kind: "invalidate", matcher }
```

So your adapter should normalize older messages into that shape before calling `fn(msg)`.

---

# **12. Extension Patterns**

## **12.1 Extend with plugins when you need instrumentation**

Good plugin uses:

* logging
* metrics
* diagnostics
* error sinks
* devtools panels

Avoid plugins for:

* business-critical control flow
* heavy persistence
* network requests on every read/write
* security-sensitive transformations

## **12.2 Extend with adapters when you need integration**

Use adapters for:

* custom snapshot storage
* service worker messaging
* shared worker invalidation
* custom cross-tab bus
* server-backed cache invalidation signals

## **12.3 Extend with independent caches when you need isolation**

```js
import { createCache } from "./cache.js";

const adminCache = createCache({
  ttl: 10_000,
  persistKey: "admin-cache",
  persist: true,
});

const publicCache = createCache({
  ttl: 120_000,
  persistKey: "public-cache",
  persist: true,
});
```

Use this when policy differences must actually be enforced by separate cache instances.

---

# **13. Migration Anti-Patterns**

## **13.1 Reconfiguring on every route**

Avoid:

```js
function onRouteChange(route) {
  configureDefaultCache({ ttl: route.ttl });
}
```

This may rebuild the default cache repeatedly.

Prefer stable global config plus per-call TTL:

```js
await prefetch(route.key, route.fetcher, { ttl: route.ttl });
```

## **13.2 Using namespace policy as enforced TTL**

Avoid assuming this enforces TTL automatically:

```js
const users = withNamespace("users");
users.setPolicy({ ttl: 10_000 });

users.set("42", user); // namespace policy is stored, but not auto-applied here
```

Prefer:

```js
const policy = users.getPolicy();

users.set("42", user, { ttl: policy.ttl });
```

Or use a dedicated cache instance.

## **13.3 Persisting everything**

Avoid:

```js
configureDefaultCache({
  persist: true,
});
```

without auditing cached values.

Prefer:

```js
configureDefaultCache({
  persist: false,
});
```

Then persist only explicit snapshots or non-sensitive caches.

---

# **14. Migration Checklist**

| Task                                                                      | Done |
| ------------------------------------------------------------------------- | ---- |
| Replace scattered cache imports with `cache.js` imports where appropriate | ☐    |
| Configure default cache once during app bootstrap                         | ☐    |
| Replace manual fetch memoization with `prefetch()`                        | ☐    |
| Replace manual optimistic update code with `mutate()` where suitable      | ☐    |
| Replace manual invalidation loops with `invalidateMany()`                 | ☐    |
| Move key prefixes into `withNamespace()` facades                          | ☐    |
| Use string keys for SSR/persistence-sensitive entries                     | ☐    |
| Move ad-hoc snapshot persistence to `snapshot()` / `hydrate()`            | ☐    |
| Wrap custom cross-tab buses in `registerCrossTabAdapter()`                | ☐    |
| Add lightweight plugin or event-bus instrumentation                       | ☐    |
| Audit persistence for sensitive data                                      | ☐    |
| Test hydrate round-trip before shipping SSR usage                         | ☐    |

---

# **15. Chapter Summary**

Migrating to `cache.js` is mostly about moving from scattered, ad-hoc patterns to a single stable facade:

* Use the default facade for app-level cache operations.
* Use `withNamespace()` to make key ownership explicit.
* Use `prefetch()` for request caching and dedupe.
* Use `mutate()` for optimistic writes.
* Use `invalidateMany()` for large invalidation waves.
* Use `snapshot()` / `hydrate()` for SSR and explicit persistence.
* Use plugins and adapters for extension, not core business logic.

This keeps RawNode Reactive’s cache layer easy to reason about, easy to instrument, and safe to evolve.

---

Reply: **“Begin Chapter 19”** to continue.

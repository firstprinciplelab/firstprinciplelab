# **RawNode Reactive — `resources/assets/js/reactive/libs/create-cache.js` Documentation**

## **CHAPTER 20 — Complete API Cheat Sheet & Copy/Paste Reference**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter is the **fast reference** for `create-cache.js`.

It compresses the full documentation into a practical, copy/paste-friendly guide for day-to-day use.

Use this chapter when you need to quickly remember:

* How to import `createCache`
* Which options exist
* What each method returns
* Which methods are reactive
* Which methods affect LRU recency
* How to write common cache flows
* Which APIs are safe for SSR
* Which behaviors are best-effort or experimental

---

# **2. Import Reference**

`create-cache.js` exports `createCache` as both a named export and a default export.

```js
import createCache from "./create-cache.js";
```

```js
import { createCache } from "./create-cache.js";
```

Both are valid.

---

# **3. Minimal Cache**

```js
import createCache from "./create-cache.js";

const cache = createCache();

cache.set("message", "hello");

console.log(cache.get("message")); // "hello"
```

---

# **4. Recommended Basic Cache**

```js
import createCache from "./create-cache.js";

const cache = createCache({
  ttl: 30_000,
  swr: 120_000,
  maxSize: 1_000,
  dedupeInterval: 250,
});
```

This gives you:

* 30 seconds fresh data
* 120 seconds stale-while-revalidate window
* LRU capacity of 1000 entries
* prefetch dedupe window of 250ms

---

# **5. Core API Quick Table**

| API          | Signature                         |        Reactive? | Touches LRU? | Purpose                               |
| ------------ | --------------------------------- | ---------------: | -----------: | ------------------------------------- |
| `get`        | `get(key)`                        |                ❌ |            ✅ | Read value with TTL/SWR/LRU semantics |
| `peek`       | `peek(key)`                       |       indirectly |            ❌ | Read current value without LRU touch  |
| `select`     | `select(key)`                     |                ✅ |            ❌ | Return per-key signal                 |
| `set`        | `set(key, value, meta?)`          |  updates signals |          n/a | Store value                           |
| `del`        | `del(key)`                        |  updates signals |          n/a | Delete one key                        |
| `invalidate` | `invalidate(keyOrTagOrPredicate)` | may update later |          n/a | Mark entries stale/invalid            |
| `clear`      | `clear(kind?)`                    |  updates signals |          n/a | Clear all/expired/stale entries       |
| `prefetch`   | `prefetch(key, fetcher, opts?)`   |   updates on set |          n/a | Fetch + store with dedupe             |
| `mutate`     | `mutate(key, updater, opts?)`     |  updates signals |          n/a | Optimistic mutation                   |
| `resource`   | `resource(fetcher, cfg)`          |                ✅ |          n/a | SWR resource handle                   |
| `subscribe`  | `subscribe(pattern, cb)`          |      event-based |          n/a | Listen to cache events                |
| `serialize`  | `serialize(opts?)`                |                ❌ |            ❌ | Export SSR/hydration snapshot         |
| `hydrate`    | `hydrate(snapshot)`               |  updates signals |          n/a | Restore snapshot                      |
| `keys`       | `keys()`                          |                ✅ |            ❌ | Return signal of key list             |
| `size`       | `size`                            |                ✅ |            ❌ | Signal of cache size                  |
| `info`       | `info()`                          |                ❌ |            ❌ | Legacy convenience snapshot           |
| `value`      | `value(key)`                      |                ❌ |            ✅ | Legacy alias for `get`                |

---

# **6. Cache Options Quick Table**

```js
const cache = createCache({
  keyEq,
  hash,

  ttl,
  swr,

  staleOnFocus,
  staleOnReconnect,

  dedupeInterval,

  schedule: {
    mode,
    sliceMs,
  },

  persist,
  persistKey,
  broadcast,

  maxSize,
  maxBytes,
  evictOnInit,

  offline: {
    queue,
    retry,
  },

  plugins,
  onError,

  // legacy aliases
  max,
  persistent,
  namespace,
  scheduleMode,
});
```

| Option             |                        Default | Meaning                                   |
| ------------------ | -----------------------------: | ----------------------------------------- |
| `keyEq`            | shallow array equality / `===` | Used for wrapper-level key matching       |
| `hash`             |        structural default hash | Converts keys to internal string identity |
| `ttl`              |                            `0` | Freshness duration in ms                  |
| `swr`              |                            `0` | Stale-while-revalidate duration in ms     |
| `staleOnFocus`     |                         `true` | Invalidate all on tab focus/visibility    |
| `staleOnReconnect` |                         `true` | Invalidate all on `online`                |
| `dedupeInterval`   |                          `200` | Prefetch dedupe window in ms              |
| `schedule.mode`    |                  `"microtask"` | Scheduler mode                            |
| `schedule.sliceMs` |                            `7` | Time-slice budget, clamped 3–50           |
| `persist`          |                        `false` | Enable persistence                        |
| `persistKey`       |                  `"rnr-cache"` | Persistence namespace                     |
| `broadcast`        |                        `false` | Enable cross-tab sync                     |
| `maxSize`          |                         `1000` | LRU capacity                              |
| `maxBytes`         |                     `Infinity` | Soft estimated byte budget                |
| `evictOnInit`      |                         `true` | Clear expired entries on boot             |
| `offline.queue`    |                        `false` | Enable internal offline queue integration |
| `plugins`          |                           `[]` | Plugin hook list                          |
| `onError`          |                 console logger | Error sink                                |

---

# **7. Legacy Compatibility Cheat Sheet**

Legacy options are still accepted.

| Legacy         | Preferred v2 name |
| -------------- | ----------------- |
| `max`          | `maxSize`         |
| `persistent`   | `persist`         |
| `namespace`    | `persistKey`      |
| `scheduleMode` | `schedule.mode`   |

Legacy methods are also still present.

| Legacy method      | Preferred usage                                 |
| ------------------ | ----------------------------------------------- |
| `cache.del(key)`   | Still valid; deletes a key                      |
| `cache.value(key)` | `cache.get(key)`                                |
| `cache.info()`     | `cache.size()`, `cache.keys()()`, `cache.stats` |

---

# **8. Keying Cheat Sheet**

## **8.1 Best key style**

Use primitive string keys:

```js
cache.set("user:1", { id: 1, name: "Ada" });
cache.set("page:/about", { title: "About" });
cache.set("settings:global", { theme: "dark" });
```

## **8.2 Good key factory**

```js
export const cacheKeys = Object.freeze({
  user(id) {
    return `user:${String(id)}`;
  },

  page(url) {
    return `page:${url}`;
  },

  post(id) {
    return `post:${String(id)}`;
  },

  postComments(id) {
    return `post:${String(id)}:comments`;
  },
});
```

## **8.3 Avoid object keys for SSR/persistence**

This works in memory:

```js
cache.set(["user", 1], { id: 1 });
```

But primitive strings are safer for:

* persistence
* hydration
* key enumeration
* glob subscriptions
* debugging

Prefer:

```js
cache.set("user:1", { id: 1 });
```

---

# **9. Read / Write Cheat Sheet**

## **9.1 Store a value**

```js
cache.set("user:1", {
  id: 1,
  name: "Ada",
});
```

## **9.2 Store with TTL override**

```js
cache.set(
  "user:1",
  { id: 1, name: "Ada" },
  { ttl: 60_000 }
);
```

## **9.3 Store with tags**

```js
cache.set(
  "user:1",
  { id: 1, name: "Ada" },
  { tags: ["#users", "#user:1"] }
);
```

## **9.4 Read normally**

```js
const user = cache.get("user:1");

if (user !== undefined) {
  console.log(user.name);
}
```

## **9.5 Read without LRU touch**

```js
const user = cache.peek("user:1");
```

## **9.6 Delete**

```js
cache.del("user:1");
```

---

# **10. Reactive Read Cheat Sheet**

Use `select()` when UI should update automatically.

```js
import { effect } from "./reactivity.js";
import createCache from "./create-cache.js";

const cache = createCache();

const user = cache.select("user:1");

effect(() => {
  console.log("User changed:", user());
});

cache.set("user:1", { id: 1, name: "Ada" });
cache.set("user:1", { id: 1, name: "Ada Lovelace" });
```

> Tip
> `get()` is for imperative reads.
> `select()` is for reactive reads.

---

# **11. Prefetch Cheat Sheet**

## **11.1 Basic prefetch**

```js
await cache.prefetch("user:1", async (signal) => {
  const res = await fetch("/api/users/1", { signal });

  if (!res.ok) {
    throw new Error(`HTTP_${res.status}`);
  }

  return res.json();
});
```

## **11.2 Prefetch with TTL and reason**

```js
await cache.prefetch(
  "user:1",
  async (signal) => {
    const res = await fetch("/api/users/1", { signal });
    if (!res.ok) throw new Error(`HTTP_${res.status}`);
    return res.json();
  },
  {
    ttl: 60_000,
    reason: "route-enter",
  }
);
```

## **11.3 Dedupe behavior**

```js
const p1 = cache.prefetch("user:1", fetchUser);
const p2 = cache.prefetch("user:1", fetchUser);

console.log(p1 === p2); // true when inside dedupeInterval
```

## **11.4 Important warning**

This rejects:

```js
await cache.prefetch("user:1");
```

because the current implementation requires a fetcher.

---

# **12. Resource Cheat Sheet**

Use `resource()` when you want data + status + errors + refresh controls.

## **12.1 Create a resource**

```js
const userRes = cache.resource(
  async (signal) => {
    const res = await fetch("/api/users/1", { signal });
    if (!res.ok) throw new Error(`HTTP_${res.status}`);
    return res.json();
  },
  {
    key: "user:1",
    ttl: 60_000,
  }
);
```

## **12.2 Read signals**

```js
console.log(userRes.status()); // "idle" | "loading" | "success" | "error" | "refreshing"
console.log(userRes.data());
console.log(userRes.error());
console.log(userRes.isStale());
```

## **12.3 Refresh manually**

```js
await userRes.refresh("manual");
```

## **12.4 Cancel current request**

```js
userRes.cancel();
```

## **12.5 Suspense-style `read()`**

```js
try {
  const user = userRes.read();
  console.log("render", user);
} catch (thrown) {
  if (thrown && typeof thrown.then === "function") {
    thrown.then(() => {
      console.log("ready:", userRes.read());
    });
  } else {
    console.error("resource error", thrown);
  }
}
```

> Note
> `resource().read()` intentionally throws a Promise when data is missing.

---

# **13. Mutation Cheat Sheet**

## **13.1 Optimistic local-only mutation**

```js
await cache.mutate("likes:post:1", (prev = 0) => prev + 1);
```

## **13.2 Server-wins mutation**

```js
await cache.mutate(
  "user:1",
  (prev) => ({
    ...(prev || {}),
    name: "Ada Lovelace",
  }),
  {
    conflict: "server-wins",
    rollbackOnError: true,

    remote: async (optimistic, prev) => {
      const res = await fetch("/api/users/1", {
        method: "PUT",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify(optimistic),
      });

      if (!res.ok) {
        throw new Error(`HTTP_${res.status}`);
      }

      return res.json();
    },
  }
);
```

## **13.3 Client-wins mutation**

```js
await cache.mutate(
  "draft:post:1",
  (prev) => ({
    ...(prev || {}),
    title: "Local Draft",
  }),
  {
    conflict: "client-wins",
    remote: async (optimistic) => {
      await fetch("/api/drafts/1", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(optimistic),
      });

      return optimistic;
    },
  }
);
```

## **13.4 Merge mutation**

```js
await cache.mutate(
  "user:1",
  (prev) => ({
    ...(prev || {}),
    localDirty: true,
  }),
  {
    conflict: "merge",

    merge(prev, optimistic, serverValue) {
      return {
        ...serverValue,
        localDirty: optimistic.localDirty,
      };
    },

    remote: async (optimistic) => {
      const res = await fetch("/api/users/1", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(optimistic),
      });

      if (!res.ok) throw new Error(`HTTP_${res.status}`);
      return res.json();
    },
  }
);
```

---

# **14. Invalidation Cheat Sheet**

## **14.1 Invalidate one key**

```js
cache.invalidate("user:1");
```

## **14.2 Invalidate by tag**

```js
cache.set("user:1", { id: 1 }, { tags: ["#users", "#user:1"] });
cache.set("user:2", { id: 2 }, { tags: ["#users", "#user:2"] });

cache.invalidate("#users");
```

## **14.3 Invalidate by predicate**

```js
cache.invalidate((key) => String(key).startsWith("user:"));
```

## **14.4 Clear everything**

```js
cache.clear();
```

## **14.5 Clear expired entries**

```js
cache.clear("expired");
```

## **14.6 Clear stale entries**

```js
cache.clear("stale");
```

---

# **15. Subscription Cheat Sheet**

## **15.1 Subscribe to everything**

```js
const off = cache.subscribe(() => true, (event) => {
  console.log("[cache event]", event);
});

// later
off();
```

## **15.2 Subscribe by glob**

```js
const off = cache.subscribe("user:*", (event) => {
  console.log("user event", event.type, event.key);
});
```

## **15.3 Subscribe by predicate**

```js
const off = cache.subscribe(
  (key, value) => String(key).startsWith("post:"),
  (event) => {
    console.log("post event", event);
  }
);
```

## **15.4 Event shapes**

```ts
type CacheEvent =
  | { type: "set"; key: any; value: any }
  | { type: "update"; key: any; value: any }
  | { type: "delete"; key: any; prev: any }
  | { type: "revalidate"; key: any; reason?: string }
  | { type: "miss"; key: any };
```

---

# **16. SSR Snapshot Cheat Sheet**

## **16.1 Serialize**

```js
const snapshot = cache.serialize({
  filter(key, value, meta) {
    return typeof key === "string" && key.startsWith("public:");
  },
});
```

## **16.2 Hydrate**

```js
cache.hydrate(window.__CACHE_SNAPSHOT__);
```

## **16.3 Safe inline JSON**

```js
function safeInlineJson(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
```

```js
const html = `
<script>
  window.__CACHE_SNAPSHOT__ = ${safeInlineJson(snapshot)};
</script>
`;
```

> Warning
> Always filter snapshots. Never serialize private/session data into public HTML.

---

# **17. Stats Cheat Sheet**

```js
console.log({
  hits: cache.stats.hits(),
  misses: cache.stats.misses(),
  sets: cache.stats.sets(),
  updates: cache.stats.updates(),
  evictions: cache.stats.evictions(),
  expirations: cache.stats.expirations(),
  revalidations: cache.stats.revalidations(),
  inflight: cache.stats.inflight(),
  bytes: cache.stats.bytes(),
});
```

## **17.1 Notes**

* `hits` increments when `get()` returns a defined value.
* `misses` comes from underlying miss events.
* `evictions` is broad: it counts delete/removal events, not only LRU capacity eviction.
* `bytes` is approximate.
* `persistReads` and `persistWrites` exist but are not meaningful persistence telemetry in this wrapper.

---

# **18. Plugin Cheat Sheet**

## **18.1 Minimal logger plugin**

```js
const loggerPlugin = {
  name: "logger",

  onInit({ policy }) {
    console.log("[cache:init]", policy);
  },

  onHit({ key }) {
    console.log("[cache:hit]", key);
  },

  onMiss({ key }) {
    console.log("[cache:miss]", key);
  },

  onSet({ key }) {
    console.log("[cache:set]", key);
  },

  onEvict({ key, prev }) {
    console.log("[cache:removed]", key, prev);
  },

  onFetchStart({ key, reason }) {
    console.log("[cache:fetch:start]", key, reason);
  },

  onFetchEnd({ key, durationMs }) {
    console.log("[cache:fetch:end]", key, durationMs);
  },

  onError(error, ctx) {
    console.warn("[cache:error]", ctx, error);
  },
};

const cache = createCache({
  plugins: [loggerPlugin],
});
```

## **18.2 Plugin safety rule**

Plugins are observational.

They should not be used as:

* security boundaries
* cancellation mechanisms
* value transformation middleware

---

# **19. Production Presets Cheat Sheet**

## **19.1 Memory-only private cache**

```js
const privateCache = createCache({
  ttl: 5_000,
  swr: 30_000,
  persist: false,
  broadcast: false,
  maxSize: 500,
});
```

## **19.2 Public persisted SWR cache**

```js
const publicCache = createCache({
  ttl: 30_000,
  swr: 120_000,
  persist: true,
  persistKey: "myapp:public-cache:v1",
  broadcast: true,
  maxSize: 2_000,
  maxBytes: 8 * 1024 * 1024,
  dedupeInterval: 250,
  schedule: { mode: "idle", sliceMs: 10 },
});
```

## **19.3 SSR request-scope cache**

```js
const ssrCache = createCache({
  ttl: 0,
  swr: 0,
  persist: false,
  broadcast: false,
  staleOnFocus: false,
  staleOnReconnect: false,
  offline: { queue: false },
});
```

## **19.4 Dev debugging cache**

```js
const devCache = createCache({
  ttl: 5_000,
  swr: 10_000,
  persist: false,
  broadcast: false,
  plugins: [
    {
      name: "dev-log",
      onHit: ({ key }) => console.log("[hit]", key),
      onMiss: ({ key }) => console.log("[miss]", key),
      onError: (err, ctx) => console.warn("[cache error]", ctx, err),
    },
  ],
});
```

---

# **20. Fast Decision Cheat Sheet**

## **Use `get()` when...**

* you need a normal imperative read
* you want LRU recency to reflect the read
* you want TTL/SWR behavior

```js
const value = cache.get(key);
```

## **Use `peek()` when...**

* you want to inspect without changing LRU recency
* you do not want hit/miss stats changed

```js
const value = cache.peek(key);
```

## **Use `select()` when...**

* your UI/effect should update reactively

```js
const sig = cache.select(key);
```

## **Use `prefetch()` when...**

* you want to load and cache data ahead of time
* repeated calls should dedupe

```js
await cache.prefetch(key, fetcher);
```

## **Use `resource()` when...**

* you need loading/error/status
* you want Suspense-style `read()`
* you want a persistent fetcher binding for SWR-style refresh flows

```js
const res = cache.resource(fetcher, { key });
```

## **Use `mutate()` when...**

* you want optimistic UI
* you may reconcile with a remote server result

```js
await cache.mutate(key, updater, { remote });
```

## **Use `serialize()` / `hydrate()` when...**

* you need SSR → client cache transfer

```js
const snap = cache.serialize({ filter });
cache.hydrate(snap);
```

---

# **21. Final Safety Cheat Sheet**

## **Do**

* Use primitive string keys.
* Use namespaced tags like `#users`.
* Split public/private caches.
* Filter SSR snapshots.
* Escape inline JSON.
* Set explicit `persistKey` in production.
* Use `resource()` for data that should revalidate.
* Use `select()` for reactive UI.
* Use plugins for telemetry.

## **Avoid**

* Persisting secrets.
* Broadcasting private data.
* Relying on object keys for SSR.
* Treating `maxBytes` as exact memory accounting.
* Assuming offline queue replay works without an app-level dispatcher.
* Mutating `cache.policy.value` expecting runtime reconfiguration.
* Calling `prefetch(key)` without a fetcher.

---

# **22. Summary**

This cheat sheet gives you the “daily driver” reference for `create-cache.js`:

* **Core read/write:** `get`, `peek`, `set`, `del`
* **Reactive binding:** `select`, `size`, `keys`
* **Async loading:** `prefetch`, `resource`
* **Optimistic updates:** `mutate`
* **Invalidation:** `invalidate`, `clear`
* **SSR:** `serialize`, `hydrate`
* **Observability:** `stats`, `policy.value`, `subscribe`, `plugins`

If you remember only one practical rule:

> Use **primitive string keys**, **separate public/private caches**, and **bind UI through `select()` or `resource()`**.

---

Reply: **“Begin Chapter 21”** to continue.

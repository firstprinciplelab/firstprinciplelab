# **RawNode Reactive — `resources/assets/js/reactive/libs/storage.js` Documentation**

## **CHAPTER 19 — Integration Patterns with RawNode Reactive Apps**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **19.1 Chapter Purpose**

This chapter shows how to integrate `storage.js` into larger RawNode Reactive applications without pretending that `storage.js` knows about routers, resources, signals, controllers, views, or hydration directly.

The important boundary is:

> `storage.js` is a standalone persistence module.
> It exposes storage primitives.
> Application layers decide how to use those primitives.

This means you can safely use it for:

* API/resource caching
* route payload caching
* hydration payload persistence
* controller/model state snapshots
* cross-tab cache invalidation
* fallback cache behavior in SSR/no-IDB environments

But the module itself does **not** import or call RawNode Reactive modules directly.

---

# **19.2 Integration Boundary**

## **19.2.1 What `storage.js` directly provides**

The module directly provides:

```js
import {
  configureIDBScheduler,
  createIDBDriver,
  idbPersistence,
  estimateIDBUsage,
  compactIDB,
  sweepExpired,
  listIDBKeys,
  exportIDBSnapshot,
  importIDBSnapshot,
  onIDBBroadcast,
} from "./storage.js";
```

The modern driver provides:

```js
const cache = idbPersistence();

await cache.set(key, value, meta);
await cache.get(key);
await cache.del(key);
await cache.clear(prefix);
await cache.scan({ prefix, index, range, onChunk });
await cache.sweep();
```

## **19.2.2 What it does not directly provide**

`storage.js` does **not** directly provide:

* route matching
* HTTP request orchestration
* signal creation
* component lifecycle hooks
* template hydration
* DOM rendering
* server synchronization
* offline mutation replay

Those belong to other layers.

> Note
> The examples in this chapter use minimal stubs for app-level concepts like `resource`, `router`, or `signal`. Those stubs are not APIs exported by `storage.js`.

---

# **19.3 Integration Pattern 1 — Shared Cache Singleton**

## **Scenario**

You want one shared storage driver used across your app.

## **Code**

```js
// app-cache.js
import {
  configureIDBScheduler,
  idbPersistence,
} from "./storage.js";

configureIDBScheduler({
  mode: "raf",
  sliceMs: 6,
});

export const cache = idbPersistence({
  dbName: "rawnode-reactive-cache",
  store: "kv",

  indexes: {
    ttlIndex: true,
    tagIndex: true,
  },

  payload: {
    maxChunkBytes: 512 * 1024,
    useCompression: false,
    useEncryption: false,
  },

  scheduler: {
    mode: "raf",
    sliceMs: 6,
  },

  channel: "rnr-idb",

  onError(error) {
    console.warn("[cache]", error?.name, error?.message);
  },
});
```

## **Usage**

```js
// somewhere in the app
import { cache } from "./app-cache.js";

await cache.set("settings:theme", "dark", {
  tags: ["settings"],
});

const theme = await cache.get("settings:theme");
```

## **Why this works well**

* One driver means consistent options.
* One `dbName` avoids fragmentation.
* Default `"kv"` store keeps maintenance helpers compatible.
* Central `onError` makes debugging easier.

## **Gotchas**

> Warning
> Create the driver after calling `configureIDBScheduler()` if you want the driver to inherit module-global scheduler defaults.

---

# **19.4 Integration Pattern 2 — API Cache Wrapper**

## **Scenario**

You want a reusable helper that caches `fetch()` responses.

## **Code**

```js
// cached-json.js
import { cache } from "./app-cache.js";

export async function cachedJson(url, {
  method = "GET",
  ttl = 60_000,
  tags = [],
  fetchOptions = {},
} = {}) {
  const normalizedMethod = String(method).toUpperCase();
  const key = `api:${normalizedMethod}:${url}`;

  const cached = await cache.get(key);
  if (cached != null) {
    return cached;
  }

  const response = await fetch(url, {
    ...fetchOptions,
    method: normalizedMethod,
    headers: {
      Accept: "application/json",
      ...(fetchOptions.headers || {}),
    },
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} for ${url}`);
  }

  const data = await response.json();

  await cache.set(key, data, {
    ttl,
    tags: ["api", ...tags],
  });

  return data;
}
```

## **Usage**

```js
import { cachedJson } from "./cached-json.js";

const profile = await cachedJson("/api/me", {
  ttl: 5 * 60_000,
  tags: ["user", "session"],
});
```

## **Expected behavior**

* First call fetches from the server.
* Later calls within TTL load from IndexedDB.
* Once TTL expires, `cache.get()` returns `null`, and the helper refetches.

## **Best practices**

* Keep cache keys deterministic.
* Always include the HTTP method in the key.
* Use tags like `api`, `user`, `session`, or `route:/dashboard` for invalidation.

---

# **19.5 Integration Pattern 3 — Stale-While-Revalidate Resource Cache**

## **Scenario**

You want a resource to render cached data immediately, then refresh in the background.

## **External concept**

This pattern uses a tiny resource-like wrapper. It is not exported by `storage.js`.

## **Code**

```js
// swr-resource.js
import { cache } from "./app-cache.js";

export function createCachedResource(key, loader, {
  ttl = 60_000,
  tags = [],
  onUpdate = () => {},
  onError = (error) => console.warn("[resource]", error),
} = {}) {
  let current = null;
  let loading = false;

  async function read() {
    const cached = await cache.get(key);

    if (cached != null) {
      current = cached;
      onUpdate(current);

      // Refresh in background.
      refresh().catch(onError);

      return current;
    }

    return refresh();
  }

  async function refresh() {
    if (loading) return current;

    loading = true;

    try {
      const fresh = await loader();

      current = fresh;

      await cache.set(key, fresh, {
        ttl,
        tags,
      });

      onUpdate(current);

      return current;
    } finally {
      loading = false;
    }
  }

  async function clear() {
    current = null;
    await cache.del(key);
    onUpdate(current);
  }

  return {
    read,
    refresh,
    clear,
    get value() {
      return current;
    },
  };
}
```

## **Usage**

```js
import { createCachedResource } from "./swr-resource.js";

const userResource = createCachedResource(
  "api:GET:/api/me",
  () => fetch("/api/me").then((r) => r.json()),
  {
    ttl: 5 * 60_000,
    tags: ["api", "user", "session"],
    onUpdate(user) {
      console.log("user updated:", user);
    },
  }
);

const user = await userResource.read();
```

## **Why this pattern is useful**

* Cached data renders fast.
* Fresh data eventually replaces it.
* TTL prevents permanently stale data.
* `cache.del(key)` gives targeted invalidation.

## **Gotchas**

> Warning
> `storage.js` does not implement request cancellation. If you need abortable fetches, add `AbortController` in the app layer.

---

# **19.6 Integration Pattern 4 — Router Payload Cache**

## **Scenario**

You want to cache route payloads so navigation can reuse recently loaded data.

## **External concept**

The `router` object below is a minimal app-level stub. It is not exported by `storage.js`.

## **Code**

```js
// route-cache.js
import { cache } from "./app-cache.js";

export function routeKey(path) {
  return `route:${path}`;
}

export async function getRoutePayload(path, loader, {
  ttl = 2 * 60_000,
} = {}) {
  const key = routeKey(path);

  const cached = await cache.get(key);
  if (cached != null) return cached;

  const payload = await loader(path);

  await cache.set(key, payload, {
    ttl,
    tags: ["route", `route:${path}`],
  });

  return payload;
}

export async function clearRoutePayload(path) {
  await cache.del(routeKey(path));
}

export async function clearAllRoutePayloads() {
  await cache.clear("route:");
}
```

## **Usage**

```js
import {
  getRoutePayload,
  clearAllRoutePayloads,
} from "./route-cache.js";

const router = {
  async navigate(path) {
    const payload = await getRoutePayload(path, async (p) => {
      const response = await fetch(`/routes${p}.json`);
      if (!response.ok) throw new Error(`Route load failed: ${p}`);
      return response.json();
    });

    console.log("render route with payload:", payload);
  },
};

await router.navigate("/dashboard");

// Later:
await clearAllRoutePayloads();
```

## **Expected behavior**

* First navigation loads from the server.
* Later navigation within TTL loads from cache.
* `clear("route:")` invalidates route payloads by prefix.

## **Gotchas**

> Warning
> Prefix clearing can leave orphan chunks/tag rows. If route payloads are large or frequently cleared, schedule `compactIDB()` periodically.

---

# **19.7 Integration Pattern 5 — Hydration Payload Persistence**

## **Scenario**

You want to persist a small hydration payload after SSR so the client can recover or reuse it.

## **Code**

```js
// hydration-cache.js
import { cache } from "./app-cache.js";

export function hydrationKey(name) {
  return `hydration:${name}`;
}

export async function saveHydrationPayload(name, payload, {
  ttl = 60_000,
} = {}) {
  await cache.set(hydrationKey(name), payload, {
    ttl,
    tags: ["hydration"],
  });
}

export async function loadHydrationPayload(name) {
  return cache.get(hydrationKey(name));
}

export async function clearHydrationPayloads() {
  await cache.clear("hydration:");
}
```

## **Usage**

```js
import {
  saveHydrationPayload,
  loadHydrationPayload,
} from "./hydration-cache.js";

await saveHydrationPayload("home", {
  props: {
    title: "Home",
    user: { id: 1, name: "Ada" },
  },
}, {
  ttl: 30_000,
});

const payload = await loadHydrationPayload("home");

if (payload) {
  console.log("hydrate from cache:", payload);
}
```

## **Best practices**

* Keep hydration payloads small.
* Use short TTLs.
* Do not persist sensitive server-only data.
* Avoid storing raw HTML unless your rendering layer sanitizes or treats it safely.

> Warning
> `storage.js` stores and returns data. It does not sanitize HTML or protect against unsafe rendering. DOM safety belongs to the rendering layer.

---

# **19.8 Integration Pattern 6 — Reactive Signal Bridge**

## **Scenario**

You want storage-backed state that updates a signal-like value.

## **External concept**

The `createSignal()` below is a tiny stub. It is not exported by `storage.js`.

## **Code**

```js
// minimal-signal.js
export function createSignal(initialValue) {
  let value = initialValue;
  const subscribers = new Set();

  function get() {
    return value;
  }

  function set(next) {
    value = next;
    for (const subscriber of subscribers) {
      subscriber(value);
    }
  }

  function subscribe(fn) {
    subscribers.add(fn);
    return () => subscribers.delete(fn);
  }

  return [get, set, subscribe];
}
```

## **Storage-backed signal**

```js
// persisted-signal.js
import { cache } from "./app-cache.js";
import { createSignal } from "./minimal-signal.js";

export function createPersistedSignal(key, initialValue, {
  ttl = 0,
  tags = [],
} = {}) {
  const [get, setSignal, subscribe] = createSignal(initialValue);

  let ready = false;

  async function load() {
    const stored = await cache.get(key);

    if (stored != null) {
      setSignal(stored);
    }

    ready = true;

    return get();
  }

  async function set(next) {
    setSignal(next);

    await cache.set(key, next, {
      ttl,
      tags,
    });

    return next;
  }

  async function clear() {
    setSignal(initialValue);
    await cache.del(key);
  }

  return {
    get,
    set,
    subscribe,
    load,
    clear,
    get ready() {
      return ready;
    },
  };
}
```

## **Usage**

```js
import { createPersistedSignal } from "./persisted-signal.js";

const theme = createPersistedSignal("settings:theme", "light", {
  tags: ["settings"],
});

theme.subscribe((value) => {
  document.documentElement.dataset.theme = value;
});

await theme.load();

await theme.set("dark");
```

## **Expected behavior**

* On startup, the signal loads from cache if present.
* Updates write to cache.
* Subscribers are notified synchronously by the signal stub.

## **Gotchas**

> Note
> This pattern writes on every `set()`. If your signal changes rapidly, debounce writes at the application layer.

---

# **19.9 Integration Pattern 7 — Debounced Persistence for Fast State**

## **Scenario**

You have UI state that changes often, like form drafts or scroll state.

Writing every change to IndexedDB is unnecessary. Debounce the writes.

## **Code**

```js
// debounced-cache.js
import { cache } from "./app-cache.js";

export function createDebouncedCacheWriter({
  delayMs = 250,
} = {}) {
  const timers = new Map();

  function scheduleSet(key, value, meta = {}) {
    clearTimeout(timers.get(key));

    const timer = setTimeout(() => {
      timers.delete(key);
      cache.set(key, value, meta).catch((error) => {
        console.warn("[debounced-cache]", error?.name, error?.message);
      });
    }, delayMs);

    timers.set(key, timer);
  }

  function cancel(key) {
    clearTimeout(timers.get(key));
    timers.delete(key);
  }

  function cancelAll() {
    for (const timer of timers.values()) {
      clearTimeout(timer);
    }

    timers.clear();
  }

  return {
    scheduleSet,
    cancel,
    cancelAll,
  };
}
```

## **Usage**

```js
import { createDebouncedCacheWriter } from "./debounced-cache.js";

const drafts = createDebouncedCacheWriter({
  delayMs: 300,
});

const input = document.querySelector("#draft");

input.addEventListener("input", () => {
  drafts.scheduleSet("draft:compose", input.value, {
    ttl: 24 * 60 * 60_000,
    tags: ["draft"],
  });
});
```

## **Why this pattern is useful**

* Prevents excessive `set()` calls.
* Reduces transaction churn.
* Keeps UI responsive.

## **Gotchas**

> Warning
> Debounced writes can be lost if the page closes before the timer fires. For critical data, flush immediately on important lifecycle events.

---

# **19.10 Integration Pattern 8 — Cross-Tab Invalidation**

## **Scenario**

When one tab updates or clears storage, other tabs should refresh local UI state.

## **Code**

```js
// storage-events.js
export function listenToStorageEvents({
  dbName = "rawnode-reactive-cache",
  channel = "rnr-idb",
  onMessage = () => {},
} = {}) {
  if (typeof BroadcastChannel !== "function") {
    return () => {};
  }

  const bc = new BroadcastChannel(channel);

  const listener = (event) => {
    const msg = event?.data;

    if (!msg || msg.db !== dbName) return;

    onMessage(msg);
  };

  bc.addEventListener("message", listener);

  return () => {
    bc.removeEventListener("message", listener);
    bc.close();
  };
}
```

## **Usage**

```js
import { listenToStorageEvents } from "./storage-events.js";

const stop = listenToStorageEvents({
  onMessage(msg) {
    if (msg.type === "set") {
      console.log("Cache key changed:", msg.key);
    }

    if (msg.type === "clear") {
      console.log("Cache cleared:", msg.prefix || "all");
    }

    if (msg.type === "sweep") {
      console.log("Expired rows removed:", msg.removed);
    }
  },
});
```

## **Why this pattern is preferred**

The native `BroadcastChannel` listener reads `event.data`, which matches standard browser behavior.

## **Gotchas**

> Warning
> Broadcast messages are hints, not durable events. If a tab misses a message, it should still be able to recover by reading storage or refetching data.

---

# **19.11 Integration Pattern 9 — Logout Cleanup**

## **Scenario**

When the user logs out, you want to clear session-related data without deleting all app caches.

## **Code**

```js
// logout-cleanup.js
import { cache } from "./app-cache.js";
import { compactIDB } from "./storage.js";

export async function clearSessionCaches() {
  await cache.clear("session:");
  await cache.clear("user:");
  await cache.clear("auth:");
  await cache.clear("hydration:");

  // Optional: reclaim orphaned chunks/tag rows later.
  compactIDB("rawnode-reactive-cache").catch(() => {});
}
```

## **Usage**

```js
import { clearSessionCaches } from "./logout-cleanup.js";

async function logout() {
  await fetch("/logout", { method: "POST" });
  await clearSessionCaches();

  location.href = "/login";
}
```

## **Best practices**

* Keep session-related keys under predictable prefixes.
* Do not store long-lived auth secrets in IndexedDB.
* Use compaction if session payloads can be large.

---

# **19.12 Integration Pattern 10 — Cache Facade with Strict Miss Semantics**

## **Scenario**

You want a small app-level facade that makes cache behavior explicit.

## **Code**

```js
// cache-facade.js
import { cache } from "./app-cache.js";

export async function remember(key, loader, {
  ttl = 60_000,
  tags = [],
  compress = false,
} = {}) {
  const hit = await cache.get(key);

  if (hit != null) {
    return {
      value: hit,
      source: "cache",
    };
  }

  const fresh = await loader();

  await cache.set(key, fresh, {
    ttl,
    tags,
    compress,
  });

  return {
    value: fresh,
    source: "loader",
  };
}

export async function forget(key) {
  await cache.del(key);
}

export async function forgetPrefix(prefix) {
  await cache.clear(prefix);
}
```

## **Usage**

```js
import { remember } from "./cache-facade.js";

const { value: dashboard, source } = await remember(
  "api:GET:/api/dashboard",
  () => fetch("/api/dashboard").then((r) => r.json()),
  {
    ttl: 60_000,
    tags: ["api", "dashboard"],
  }
);

console.log("loaded from:", source);
console.log(dashboard);
```

## **Why this pattern is useful**

* The caller knows whether data came from cache or loader.
* `get() === null` is treated as the only cache miss signal.
* The app layer owns fetch/retry/error behavior.

---

# **19.13 Integration Pattern 11 — Admin Cache Diagnostics Panel**

## **Scenario**

You want a debug/admin panel that lists keys, estimates usage, and exports a small snapshot.

## **Code**

```js
// cache-diagnostics.js
import {
  estimateIDBUsage,
  listIDBKeys,
  exportIDBSnapshot,
  sweepExpired,
  compactIDB,
} from "./storage.js";

export async function getCacheDiagnostics({
  dbName = "rawnode-reactive-cache",
  prefix = "",
  limit = 100,
} = {}) {
  const [usage, keys] = await Promise.all([
    estimateIDBUsage(),
    listIDBKeys(dbName, {
      store: "kv",
      prefix,
      limit,
    }),
  ]);

  return {
    dbName,
    prefix,
    usage,
    keys,
  };
}

export async function repairCache(dbName = "rawnode-reactive-cache") {
  const swept = await sweepExpired(dbName);
  const compacted = await compactIDB(dbName);

  return {
    swept,
    compacted,
  };
}

export async function exportDiagnosticsSnapshot({
  dbName = "rawnode-reactive-cache",
  prefix = "",
  limitBytes = 150_000,
} = {}) {
  return exportIDBSnapshot(dbName, {
    prefix,
    limitBytes,
  });
}
```

## **Usage**

```js
import {
  getCacheDiagnostics,
  repairCache,
} from "./cache-diagnostics.js";

console.log(await getCacheDiagnostics({
  prefix: "api:",
}));

console.log(await repairCache());
```

## **Gotchas**

> Warning
> `exportIDBSnapshot()` is best suited for small, uncompressed, unencrypted, non-chunked JSON values. Snapshot values may be `null` for entries requiring the internal decode pipeline.

---

# **19.14 Integration Pattern 12 — Graceful SSR / No-IDB Mode**

## **Scenario**

Your code may run during SSR or in restricted browser environments. You want safe behavior, but not false confidence.

## **Code**

```js
// storage-mode.js
import { idbPersistence } from "./storage.js";

export function createAppCache(dbName = "rawnode-reactive-cache") {
  const cache = idbPersistence({
    dbName,
    onError(error) {
      console.warn("[storage]", error?.name, error?.message);
    },
  });

  return {
    cache,

    get persistent() {
      return cache.available();
    },

    async probe() {
      if (!cache.available()) {
        return {
          ok: false,
          persistent: false,
          reason: "IndexedDB unavailable; using memory fallback",
        };
      }

      const key = "__probe__";

      try {
        await cache.set(key, { ok: true }, { ttl: 5_000 });
        const loaded = await cache.get(key);
        await cache.del(key);

        return {
          ok: !!loaded?.ok,
          persistent: true,
          reason: loaded?.ok ? "IndexedDB usable" : "Probe failed",
        };
      } catch (error) {
        return {
          ok: false,
          persistent: true,
          reason: error?.message || String(error),
        };
      }
    },
  };
}
```

## **Usage**

```js
import { createAppCache } from "./storage-mode.js";

const appStorage = createAppCache();

const probe = await appStorage.probe();

if (!probe.ok) {
  console.warn("Storage degraded:", probe.reason);
}
```

## **Expected behavior**

* In real browser IDB mode, probe should pass.
* In SSR/no-IDB mode, `persistent` is false and cache is memory-only.

---

# **19.15 Integration Principles Summary**

When integrating `storage.js`, keep these principles:

## **1. Keep storage as a cache layer**

Do not use it as the only source of truth.

```txt
Cache miss → refetch / recompute
Decode failure → cache miss
Expired TTL → cache miss
No IndexedDB → memory-only cache
```

## **2. Own your key strategy**

Use stable prefixes:

```txt
api:
route:
resource:
user:
session:
hydration:
settings:
draft:
```

## **3. Use TTLs everywhere**

TTL keeps the cache from growing forever.

## **4. Compact when you use chunks or prefix clears**

Chunk and tag debris can accumulate by design.

## **5. Use native BroadcastChannel listeners for production**

Read messages from `event.data`.

## **6. Treat snapshots as diagnostics, not universal backups**

Snapshot export has known limitations around chunked/compressed/encrypted payloads.

## **7. Keep external integrations thin**

Routers, resources, signals, and controllers should call storage APIs.
Storage should not know about them.

---

# **19.16 Chapter Summary**

This chapter showed how to place `storage.js` inside a complete RawNode Reactive app architecture without overextending its role.

The best integrations follow this shape:

```txt
Router / Resource / Controller / Signal layer
        ↓
  App-level cache facade
        ↓
   idbPersistence()
        ↓
      IndexedDB
```

This keeps the module:

* standalone
* testable
* easy to replace
* safe in SSR/no-IDB contexts
* predictable under cache misses and TTL expiry

---

# **CHAPTER 19 COMPLETE**

Reply: **“Begin Chapter 20”** to continue.

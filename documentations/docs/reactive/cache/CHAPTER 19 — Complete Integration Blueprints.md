# **RawNode Reactive Cache — `resources/assets/js/reactive/libs/cache.js` Documentation**

## **CHAPTER 19 — Complete Integration Blueprints**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter provides **complete integration blueprints** for using `cache.js` in real RawNode Reactive applications.

Unlike the smaller recipes from earlier chapters, these blueprints show how to organize cache usage across files and app boundaries:

* App bootstrap configuration
* Namespaced feature caches
* Route-level prefetching
* SSR snapshot + client hydration
* Explicit snapshot persistence
* Cross-tab invalidation
* Lightweight diagnostics
* Safe teardown patterns

> Note
> These examples stay within the confirmed `cache.js` public API. Where an app/router/view system is needed, it is represented as a minimal stub.

---

# **2. Blueprint 1 — Application Cache Bootstrap Module**

## **2.1 Scenario**

You want one central file that configures the default cache once and exports feature-level namespaces.

This keeps the rest of your app clean:

```js
import { usersCache } from "./app-cache.js";

usersCache.set("42", user);
```

Instead of every feature repeatedly importing and configuring the cache.

---

## **2.2 File: `app-cache.js`**

```js
// app-cache.js
import {
  configureDefaultCache,
  configureScheduler,
  withNamespace,
  useCachePlugin,
} from "./resources/assets/js/reactive/libs/cache.js";

// 1) Configure default cache once during application bootstrap.
configureDefaultCache({
  ttl: 60_000,
  swr: true,
  dedupeInterval: 250,

  maxSize: 2_000,
  maxBytes: 8 * 1024 * 1024,

  persist: false,
  broadcast: false,

  schedule: {
    mode: "microtask",
    sliceMs: 7,
  },
});

// 2) Configure cooperative slicing for facade bulk operations.
configureScheduler({
  mode: "idle",
  sliceMs: 8,
  maxOpsPerTick: 500,
});

// 3) Optional lightweight production-safe error logging.
export const stopCachePlugin = useCachePlugin({
  onError(error, ctx) {
    console.warn("[RawNode cache error]", ctx, error);
  },
});

// 4) Export feature namespaces.
export const authCache = withNamespace("auth");
export const usersCache = withNamespace("users");
export const postsCache = withNamespace("posts");
export const routeCache = withNamespace("route");
export const uiCache = withNamespace("ui");
```

---

## **2.3 Feature usage**

```js
// users-feature.js
import { usersCache } from "./app-cache.js";

export async function loadUser(id) {
  return usersCache.prefetch(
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

export function getCachedUser(id) {
  return usersCache.get(id);
}

export function updateCachedUser(id, patch) {
  return usersCache.mutate(id, (prev) => ({
    ...(prev || {}),
    ...patch,
  }));
}
```

---

## **2.4 Why this blueprint works**

This blueprint follows the safest production pattern:

* Configure once.
* Use namespaces for feature ownership.
* Keep plugins lightweight.
* Apply per-call TTL where feature freshness differs from the global default.
* Avoid repeated `configureDefaultCache()` calls during route/view updates.

---

# **3. Blueprint 2 — Route Prefetch + Render Cache**

## **3.1 Scenario**

You want route transitions to feel instant:

1. Prefetch route payloads when links are hovered/focused.
2. On navigation, read cached route data immediately.
3. Fetch only if missing.
4. Invalidate route payloads when global content changes.

---

## **3.2 File: `route-cache.js`**

```js
// route-cache.js
import { routeCache } from "./app-cache.js";
import { invalidateTag } from "./resources/assets/js/reactive/libs/cache.js";

function routeKey(url) {
  const u = new URL(url, location.origin);
  return u.pathname + u.search;
}

async function fetchRoutePayload(url, signal) {
  const res = await fetch(url, {
    signal,
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
    },
  });

  if (!res.ok) throw new Error(`route_${res.status}`);

  return res.json();
}

export function prefetchRoute(url, reason = "route-prefetch") {
  return routeCache.prefetch(
    routeKey(url),
    (signal) => fetchRoutePayload(url, signal),
    {
      ttl: 15_000,
      reason,
    }
  );
}

export async function loadRoute(url) {
  const key = routeKey(url);

  const cached = routeCache.get(key);
  if (cached !== undefined) {
    return cached;
  }

  const payload = await fetchRoutePayload(url);
  routeCache.set(key, payload, {
    ttl: 15_000,
    tags: ["route"],
  });

  return payload;
}

export function invalidateRoutes() {
  invalidateTag("route");
}
```

---

## **3.3 Browser link wiring**

```js
// route-prefetch-wiring.js
import { prefetchRoute } from "./route-cache.js";

document.addEventListener("mouseover", (event) => {
  const link = event.target.closest?.("a[data-prefetch]");
  if (!link) return;

  prefetchRoute(link.href, "hover").catch(() => {});
});

document.addEventListener("focusin", (event) => {
  const link = event.target.closest?.("a[data-prefetch]");
  if (!link) return;

  prefetchRoute(link.href, "focus").catch(() => {});
});
```

---

## **3.4 Minimal navigation stub**

```js
// router-stub.js
import { loadRoute } from "./route-cache.js";

export async function navigate(url) {
  const payload = await loadRoute(url);

  // Replace this with your RawNode view/render integration.
  renderRoute(payload);

  history.pushState({}, "", url);
}

function renderRoute(payload) {
  console.log("Render route payload:", payload);
}
```

---

## **3.5 Gotchas**

* `routeCache.prefetch()` stores namespaced keys like `route::/dashboard`.
* Tags are global, not namespace-local. The tag `"route"` can be invalidated via `invalidateTag("route")`.
* If route JSON includes user-specific data, clear/invalidate route cache on logout or user switch.

---

# **4. Blueprint 3 — SSR Snapshot + Client Hydration**

## **4.1 Scenario**

You want server-rendered pages to ship with warm cache state so the client can hydrate without refetching immediately.

---

## **4.2 Server-side render example**

```js
// server-render.mjs
import {
  configureDefaultCache,
  set,
  snapshot,
} from "./resources/assets/js/reactive/libs/cache.js";

function safeJson(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export async function renderDashboardPage() {
  configureDefaultCache({
    ttl: 60_000,
    swr: true,
    persist: false,
    broadcast: false,
  });

  // Seed SSR data into the cache.
  set("route:/dashboard", {
    title: "Dashboard",
    stats: {
      users: 42,
      posts: 128,
    },
  });

  const cacheSnapshot = snapshot();

  return `
<!doctype html>
<html>
  <head>
    <title>Dashboard</title>
  </head>
  <body>
    <div id="app">
      <h1>Dashboard</h1>
    </div>

    <script type="application/json" id="__RNR_CACHE__">${safeJson(cacheSnapshot)}</script>
    <script type="module" src="/assets/client-entry.js"></script>
  </body>
</html>
`;
}
```

---

## **4.3 Client hydration example**

```js
// client-entry.js
import {
  hydrate,
  get,
} from "/resources/assets/js/reactive/libs/cache.js";

function readEmbeddedCacheSnapshot() {
  const el = document.getElementById("__RNR_CACHE__");
  if (!el) return null;

  try {
    return JSON.parse(el.textContent || "null");
  } catch {
    return null;
  }
}

const snap = readEmbeddedCacheSnapshot();

await hydrate(snap);

const dashboard = get("route:/dashboard");

console.log("Hydrated dashboard cache:", dashboard);
```

---

## **4.4 SSR key rule**

For SSR snapshot portability, prefer primitive string keys:

```js
set("route:/dashboard", payload);
set("user:42", user);
set("settings:theme", "dark");
```

Avoid relying on object-key identity across server and client:

```js
// Avoid for SSR round-trip:
set({ type: "route", path: "/dashboard" }, payload);
```

The underlying snapshot format preserves primitive keys directly. Non-primitive keys may hydrate back as hash-like strings.

---

# **5. Blueprint 4 — Explicit Snapshot Persistence**

## **5.1 Scenario**

You want cache state to survive reloads, but you do **not** want to enable broad automatic persistence for every cache write.

Instead, you explicitly decide when to save and restore snapshots.

---

## **5.2 Memory adapter for development**

```js
// dev-persistence.js
import {
  registerPersistenceAdapter,
  snapshot,
  hydrate,
} from "./resources/assets/js/reactive/libs/cache.js";

const memory = new Map();

registerPersistenceAdapter({
  save(key, snap) {
    memory.set(key, snap);
  },
  load(key) {
    return memory.get(key) || null;
  },
});

export async function restoreDevSnapshot() {
  await hydrate(null, { persistKey: "dev:cache:v1" });
}

export function saveDevSnapshot() {
  snapshot({ persistKey: "dev:cache:v1" });
}
```

---

## **5.3 IndexedDB adapter for production**

```js
// idb-snapshot-persistence.js
import {
  createIDBDriver,
  registerPersistenceAdapter,
  snapshot,
  hydrate,
} from "./resources/assets/js/reactive/libs/cache.js";

const driver = createIDBDriver({
  dbName: "my-app-cache",
  storeName: "snapshots",
});

registerPersistenceAdapter({
  save(key, snap) {
    return driver.save(key, snap);
  },
  load(key) {
    return driver.load(key);
  },
});

const SNAPSHOT_KEY = "my-app:cache:v1";

export async function restoreCacheSnapshot() {
  await hydrate(null, { persistKey: SNAPSHOT_KEY });
}

export function saveCacheSnapshot() {
  return snapshot({ persistKey: SNAPSHOT_KEY });
}
```

---

## **5.4 Save snapshot on safe app events**

```js
import { saveCacheSnapshot } from "./idb-snapshot-persistence.js";

window.addEventListener("pagehide", () => {
  saveCacheSnapshot();
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    saveCacheSnapshot();
  }
});
```

---

## **5.5 Gotchas**

* `snapshot({ persistKey })` uses the registered persistence adapter.
* If no adapter is registered, `snapshot()` still returns a snapshot but does not save it externally.
* Adapter errors are best-effort and swallowed by the facade.
* If you need strong persistence guarantees, your adapter should log/track errors internally.

---

# **6. Blueprint 5 — Cross-Tab Logout Invalidation**

## **6.1 Scenario**

A user logs out in one tab. Other tabs should invalidate user-specific cache data.

You want this behavior without syncing every cache value.

---

## **6.2 Cross-tab adapter module**

```js
// cache-cross-tab.js
import {
  registerCrossTabAdapter,
} from "./resources/assets/js/reactive/libs/cache.js";

const channel = new BroadcastChannel("my-app-cache-invalidations");
const INSTANCE_ID = Math.random().toString(36).slice(2);

registerCrossTabAdapter({
  publish(message) {
    channel.postMessage({
      ...message,
      _from: INSTANCE_ID,
      sentAt: Date.now(),
    });
  },

  subscribe(handler) {
    const onMessage = (event) => {
      const message = event.data;

      if (!message || message._from === INSTANCE_ID) {
        return;
      }

      if (message.kind !== "invalidate" && message.kind !== "revalidate") {
        return;
      }

      handler(message);
    };

    channel.addEventListener("message", onMessage);

    return () => {
      channel.removeEventListener("message", onMessage);
    };
  },
});
```

---

## **6.3 Logout action**

```js
// logout.js
import {
  invalidateMany,
  getDefaultCache,
} from "./resources/assets/js/reactive/libs/cache.js";

export async function logout() {
  await fetch("/api/logout", {
    method: "POST",
    credentials: "same-origin",
  }).catch(() => {});

  // Coarse invalidation for user-owned data.
  await invalidateMany({
    tags: ["auth", "users", "route"],
    keys: [
      "auth::session",
      "auth::csrf",
      "users::me",
    ],
  });

  // Optional hard clear if your app policy requires it.
  getDefaultCache().clear("all");
}
```

---

## **6.4 Gotchas**

* Adapter invalidation messages should be serializable.
* Prefer key/tag invalidation over predicate invalidation for cross-tab usage.
* If you call `getDefaultCache().clear("all")`, that is an underlying cache API, not a facade event. Use it intentionally.

---

# **7. Blueprint 6 — Lightweight Cache Devtools Overlay**

## **7.1 Scenario**

During development, you want to inspect cache stats and policy without installing external tooling.

---

## **7.2 Devtools helper**

```js
// cache-devtools.js
import {
  getDefaultCache,
  on,
  useCachePlugin,
} from "./resources/assets/js/reactive/libs/cache.js";

export function mountCacheDevtools() {
  const panel = document.createElement("pre");

  panel.style.position = "fixed";
  panel.style.right = "12px";
  panel.style.bottom = "12px";
  panel.style.zIndex = "99999";
  panel.style.maxWidth = "420px";
  panel.style.maxHeight = "260px";
  panel.style.overflow = "auto";
  panel.style.padding = "12px";
  panel.style.background = "rgba(0,0,0,0.85)";
  panel.style.color = "white";
  panel.style.font = "12px/1.4 monospace";
  panel.style.borderRadius = "8px";

  document.body.appendChild(panel);

  const cache = getDefaultCache();

  function render() {
    const info = cache.info?.();
    const policy = cache.policy?.value?.();

    const stats = {
      hits: cache.stats?.hits?.(),
      misses: cache.stats?.misses?.(),
      sets: cache.stats?.sets?.(),
      updates: cache.stats?.updates?.(),
      evictions: cache.stats?.evictions?.(),
      expirations: cache.stats?.expirations?.(),
      revalidations: cache.stats?.revalidations?.(),
      inflight: cache.stats?.inflight?.(),
      bytes: cache.stats?.bytes?.(),
    };

    panel.textContent = JSON.stringify({
      info,
      policy,
      stats,
    }, null, 2);
  }

  const offWrite = on("write", render);
  const offMutate = on("mutate", render);
  const offInvalidate = on("invalidate", render);
  const offHydrate = on("hydrate", render);
  const offFetchEnd = on("fetch:end", render);

  const stopPlugin = useCachePlugin({
    onRead() {
      render();
    },
  });

  render();

  return () => {
    offWrite();
    offMutate();
    offInvalidate();
    offHydrate();
    offFetchEnd();
    stopPlugin();
    panel.remove();
  };
}
```

---

## **7.3 Usage**

```js
import { mountCacheDevtools } from "./cache-devtools.js";

if (location.search.includes("cache-devtools=1")) {
  mountCacheDevtools();
}
```

---

## **7.4 Gotchas**

* This is development-only.
* Plugin hooks can fire frequently.
* Reading stats is cheap, but rendering a DOM overlay on every read can become noisy.
* Gate it behind a development flag or URL param.

---

# **8. Blueprint 7 — Feature-Level Cache Module With Tests**

## **8.1 Scenario**

You want feature cache behavior that is easy to unit test and does not depend on global state.

Use `createCache()` for isolated tests.

---

## **8.2 Feature module factory**

```js
// create-user-cache.js
import { createCache } from "./resources/assets/js/reactive/libs/cache.js";

export function createUserCache(opts = {}) {
  const cache = createCache({
    ttl: 30_000,
    swr: true,
    persist: false,
    broadcast: false,
    ...opts,
  });

  return {
    cache,

    setUser(id, user) {
      cache.set(`user:${id}`, user, {
        tags: ["users"],
      });
    },

    getUser(id) {
      return cache.get(`user:${id}`);
    },

    invalidateUser(id) {
      return cache.invalidate(`user:${id}`);
    },

    invalidateAllUsers() {
      return cache.invalidate("users");
    },

    async loadUser(id, fetcher) {
      return cache.prefetch(
        `user:${id}`,
        fetcher,
        {
          ttl: 30_000,
          reason: "load-user",
        }
      );
    },
  };
}
```

---

## **8.3 Minimal test**

```js
import { createUserCache } from "./create-user-cache.js";

const users = createUserCache({
  ttl: 1_000,
});

users.setUser(1, { id: 1, name: "Ava" });

console.assert(users.getUser(1).name === "Ava");

users.invalidateUser(1);

console.log("invalidated user 1");
```

---

## **8.4 Why this blueprint works**

* Tests do not share the default cache singleton.
* You can tune TTL/SWR per test.
* No app-level plugins or observers interfere with expectations.
* The feature still uses the same underlying RawNode cache engine.

---

# **9. Blueprint 8 — Safe “Clear User Data” Boundary**

## **9.1 Scenario**

On logout, tenant switch, or account switch, you need to clear user-owned cache data.

---

## **9.2 Boundary function**

```js
// clear-user-cache.js
import {
  invalidateMany,
  getDefaultCache,
} from "./resources/assets/js/reactive/libs/cache.js";

export async function clearUserCache() {
  // 1) Best-effort targeted invalidation first.
  await invalidateMany({
    tags: ["auth", "users", "private", "route"],
    keys: [
      "auth::session",
      "auth::csrf",
      "users::me",
      "route::/dashboard",
    ],
  });

  // 2) Optional hard clear when identity changes.
  // This is an underlying cache API exposed by getDefaultCache().
  getDefaultCache().clear("all");
}
```

---

## **9.3 When to hard clear**

Use `getDefaultCache().clear("all")` when:

* user identity changes
* tenant/workspace changes
* role/permission changes
* cached data could become dangerous if reused

Use targeted invalidation when:

* only a small domain changed
* you want to preserve public/static cache data
* you want fewer re-fetches after the event

---

# **10. Integration Blueprint Summary**

| Blueprint                | Best For                                   | Main APIs                                                      |
| ------------------------ | ------------------------------------------ | -------------------------------------------------------------- |
| App cache bootstrap      | Centralized production configuration       | `configureDefaultCache`, `configureScheduler`, `withNamespace` |
| Route cache              | SPA/SDSPA navigation                       | `prefetch`, `get`, `set`, `invalidateTag`                      |
| SSR hydration            | Server → client warm cache                 | `snapshot`, `hydrate`                                          |
| Explicit persistence     | Reload survival without broad auto-persist | `registerPersistenceAdapter`, `snapshot`, `hydrate`            |
| Cross-tab logout         | Multi-tab invalidation                     | `registerCrossTabAdapter`, `invalidateMany`                    |
| Devtools overlay         | Development diagnostics                    | `getDefaultCache`, `on`, `useCachePlugin`                      |
| Isolated feature cache   | Tests/libraries/subsystems                 | `createCache`                                                  |
| Clear user data boundary | Security/identity transitions              | `invalidateMany`, `getDefaultCache().clear`                    |

---

# **11. Chapter Summary**

These blueprints show how `cache.js` can be used as a stable application infrastructure layer:

* One bootstrap module for default policy
* Namespaced feature caches
* Route prefetching for fast navigation
* SSR snapshot/hydrate for warm client state
* Explicit adapter persistence when you need it
* Cross-tab invalidation for multi-tab correctness
* Isolated cache factories for testable feature modules
* Safe clearing boundaries for identity changes

The best production integrations keep the facade simple:

* configure once
* use clear string keys
* namespace by feature
* persist intentionally
* broadcast intentionally
* keep observability lightweight

---

Reply: **“Begin Chapter 20”** to continue.

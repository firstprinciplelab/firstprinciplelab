# **RawNode Reactive — `resources/assets/js/reactive/libs/create-cache.js` Documentation**

## **CHAPTER 21 — End-to-End Production Implementation**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter shows a complete, realistic `create-cache.js` integration from start to finish.

It combines the documented API into one production-style architecture:

* stable cache keys
* public and private cache instances
* route/page preloading
* resource handles
* optimistic mutation
* SSR serialization and hydration
* debug instrumentation
* safe teardown of subscriptions

Everything in this chapter uses only confirmed public APIs from `create-cache.js`:

```js
createCache()
cache.get()
cache.peek()
cache.set()
cache.del()
cache.invalidate()
cache.prefetch()
cache.resource()
cache.subscribe()
cache.serialize()
cache.hydrate()
cache.select()
cache.stats
cache.policy.value
```

---

# **2. Target Architecture**

A production RawNode Reactive app should avoid creating random cache instances in random files.

A clean integration looks like this:

```txt
resources/assets/js/reactive/app/
  cache/
    keys.js
    caches.js
    api.js
    preload.js
    resources.js
    mutations.js
    ssr.js
    debug.js
```

Each file has one job:

| File           | Purpose                                  |
| -------------- | ---------------------------------------- |
| `keys.js`      | Centralized cache key factories          |
| `caches.js`    | Public/private cache instances           |
| `api.js`       | Safe fetch helpers                       |
| `preload.js`   | Route/page prefetch helpers              |
| `resources.js` | Resource handles for UI consumption      |
| `mutations.js` | Optimistic mutations and invalidation    |
| `ssr.js`       | Snapshot serialization/hydration helpers |
| `debug.js`     | Runtime diagnostics and subscriptions    |

---

# **3. Step 1 — Centralize Cache Keys**

## **3.1 `cache/keys.js`**

```js
// resources/assets/js/reactive/app/cache/keys.js

export const cacheKeys = Object.freeze({
  page(url) {
    return `page:${String(url)}`;
  },

  user(id) {
    return `user:${String(id)}`;
  },

  userList(params = {}) {
    const page = params.page || 1;
    const q = params.q || "";

    return `users:list:page=${page}:q=${encodeURIComponent(q)}`;
  },

  post(id) {
    return `post:${String(id)}`;
  },

  postComments(id) {
    return `post:${String(id)}:comments`;
  },

  settings(scope = "global") {
    return `settings:${String(scope)}`;
  },

  scroll(url) {
    return `scroll:${String(url)}`;
  },

  session() {
    return "session";
  },
});
```

## **3.2 Why this matters**

This avoids accidental mismatches such as:

```js
cache.get("user:1");
cache.set("users:1", value);
```

A centralized key registry also keeps SSR/persistence safe because all keys are primitive strings.

> Tip
> Prefer string keys for anything that may be persisted, serialized, hydrated, logged, or matched with `subscribe("glob:*", cb)`.

---

# **4. Step 2 — Create Public and Private Caches**

## **4.1 `cache/caches.js`**

```js
// resources/assets/js/reactive/app/cache/caches.js

import createCache from "../../libs/create-cache.js";

export const publicCache = createCache({
  ttl: 30_000,
  swr: 120_000,

  persist: true,
  persistKey: "rawnode:public-cache:prod:v1",

  broadcast: true,

  maxSize: 2_000,
  maxBytes: 8 * 1024 * 1024,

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

export const privateCache = createCache({
  ttl: 5_000,
  swr: 30_000,

  persist: false,
  broadcast: false,

  maxSize: 500,

  schedule: {
    mode: "microtask",
    sliceMs: 7,
  },

  onError(err, ctx) {
    console.error("[private-cache]", {
      phase: ctx && ctx.phase,
      message: String(err && err.message ? err.message : err),
    });
  },
});
```

## **4.2 Public vs private split**

Use `publicCache` for:

* public page data
* product/catalog data
* anonymous content
* SSR-hydratable values
* cross-tab-safe data

Use `privateCache` for:

* user-specific session-derived data
* permissions
* private dashboards
* short-lived authenticated UI state

> Warning
> Do not store tokens, API secrets, refresh tokens, or CSRF secrets in either cache. `persist: false` is safer, but JavaScript-accessible memory is still readable by any script running on the same origin.

---

# **5. Step 3 — Add a Safe Fetch Helper**

## **5.1 `cache/api.js`**

```js
// resources/assets/js/reactive/app/cache/api.js

export async function fetchJson(url, signal, init = {}) {
  const res = await fetch(url, {
    ...init,
    signal,
    headers: {
      "content-type": "application/json",
      ...(init.headers || {}),
    },
  });

  if (!res.ok) {
    throw new Error(`HTTP_${res.status}`);
  }

  return res.json();
}

export async function sendJson(url, body, signal, init = {}) {
  const res = await fetch(url, {
    method: init.method || "POST",
    ...init,
    signal,
    headers: {
      "content-type": "application/json",
      ...(init.headers || {}),
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`HTTP_${res.status}`);
  }

  return res.json();
}
```

## **5.2 Why fetch helpers matter**

They keep all network behavior consistent:

* status handling
* JSON parsing
* headers
* abort signal support
* error shape

`prefetch()` and `resource()` both pass an `AbortSignal` to your fetcher when supported by the runtime.

---

# **6. Step 4 — Route and Page Preloading**

## **6.1 `cache/preload.js`**

```js
// resources/assets/js/reactive/app/cache/preload.js

import { publicCache, privateCache } from "./caches.js";
import { cacheKeys } from "./keys.js";
import { fetchJson } from "./api.js";

export function preloadPage(url) {
  return publicCache.prefetch(
    cacheKeys.page(url),
    (signal) => fetchJson(`/api/page?url=${encodeURIComponent(url)}`, signal),
    {
      ttl: 30_000,
      reason: "route-preload",
    }
  );
}

export function preloadUser(id) {
  return publicCache.prefetch(
    cacheKeys.user(id),
    (signal) => fetchJson(`/api/users/${encodeURIComponent(id)}`, signal),
    {
      ttl: 60_000,
      reason: "user-preload",
    }
  );
}

export function preloadSession() {
  return privateCache.prefetch(
    cacheKeys.session(),
    (signal) => fetchJson("/api/session", signal),
    {
      ttl: 5_000,
      reason: "session-preload",
    }
  );
}
```

## **6.2 Route loading helper**

```js
// resources/assets/js/reactive/app/cache/preload.js

export async function loadPage(url) {
  const key = cacheKeys.page(url);

  const cached = publicCache.get(key);

  if (cached !== undefined) {
    // Return immediately from cache.
    // Also refresh in the background.
    preloadPage(url).catch(() => {});
    return cached;
  }

  return preloadPage(url);
}
```

## **6.3 Expected behavior**

* First visit: fetches data and stores it.
* Repeat visit: returns cached data immediately.
* Near-simultaneous requests: deduped by `dedupeInterval`.
* When configured with `ttl` + `swr`, stale values may be served while refresh is nudged.

---

# **7. Step 5 — Resource Handles for UI**

`resource()` is useful when the UI needs loading/error/status state.

## **7.1 `cache/resources.js`**

```js
// resources/assets/js/reactive/app/cache/resources.js

import { publicCache, privateCache } from "./caches.js";
import { cacheKeys } from "./keys.js";
import { fetchJson } from "./api.js";

export function createPageResource(url) {
  return publicCache.resource(
    (signal) => fetchJson(`/api/page?url=${encodeURIComponent(url)}`, signal),
    {
      key: cacheKeys.page(url),
      ttl: 30_000,
    }
  );
}

export function createUserResource(id) {
  return publicCache.resource(
    (signal) => fetchJson(`/api/users/${encodeURIComponent(id)}`, signal),
    {
      key: cacheKeys.user(id),
      ttl: 60_000,
    }
  );
}

export function createSessionResource() {
  return privateCache.resource(
    (signal) => fetchJson("/api/session", signal),
    {
      key: cacheKeys.session(),
      ttl: 5_000,
    }
  );
}
```

---

## **7.2 Non-throwing UI consumption**

```js
import { effect } from "../../libs/reactivity.js";
import { createUserResource } from "./cache/resources.js";

const user = createUserResource(1);

effect(() => {
  const status = user.status();
  const data = user.data();
  const error = user.error();

  console.log("status:", status);
  console.log("data:", data);
  console.log("error:", error);
});

user.refresh("initial").catch(() => {});
```

Use this style when you do not want thrown Promises.

---

## **7.3 Suspense-style consumption**

```js
import { createUserResource } from "./cache/resources.js";

const user = createUserResource(1);

function renderUser() {
  try {
    const data = user.read();

    return `Hello ${data.name}`;
  } catch (thrown) {
    if (thrown && typeof thrown.then === "function") {
      thrown.then(() => {
        console.log("ready:", renderUser());
      });

      return "Loading user...";
    }

    return "Failed to load user";
  }
}

console.log(renderUser());
```

`read()` behavior:

* returns data when available
* throws a Promise while loading
* throws the stored error when resource status is `"error"`

---

# **8. Step 6 — Optimistic Mutations**

## **8.1 `cache/mutations.js`**

```js
// resources/assets/js/reactive/app/cache/mutations.js

import { publicCache } from "./caches.js";
import { cacheKeys } from "./keys.js";
import { sendJson } from "./api.js";

export async function updateUser(id, patch) {
  const key = cacheKeys.user(id);

  const result = await publicCache.mutate(
    key,
    (prev) => ({
      ...(prev || { id }),
      ...patch,
    }),
    {
      conflict: "server-wins",
      rollbackOnError: true,

      remote: async (optimistic) => {
        return sendJson(
          `/api/users/${encodeURIComponent(id)}`,
          optimistic,
          undefined,
          {
            method: "PUT",
          }
        );
      },
    }
  );

  if (result && result.ok === true) {
    publicCache.invalidate(`#user:${id}`);
    publicCache.invalidate("#users:list");
  }

  return result;
}
```

## **8.2 Store values with tags**

For tag invalidation to work well, tag related entries when storing them.

```js
import { publicCache } from "./caches.js";
import { cacheKeys } from "./keys.js";

export function seedUser(user) {
  publicCache.set(
    cacheKeys.user(user.id),
    user,
    {
      ttl: 60_000,
      tags: ["#users", `#user:${user.id}`],
    }
  );
}

export function seedUserList(params, users) {
  publicCache.set(
    cacheKeys.userList(params),
    users,
    {
      ttl: 30_000,
      tags: ["#users", "#users:list"],
    }
  );
}
```

## **8.3 Important mutation note**

`mutate()` applies the optimistic value immediately.

Remote result behavior depends on `conflict`:

| Conflict        | Result                                                     |
| --------------- | ---------------------------------------------------------- |
| `"server-wins"` | server value overwrites optimistic value                   |
| `"client-wins"` | optimistic value stays                                     |
| `"merge"`       | `merge(prev, optimistic, serverValue)` decides final value |

---

# **9. Step 7 — SSR Snapshot Support**

## **9.1 `cache/ssr.js`**

```js
// resources/assets/js/reactive/app/cache/ssr.js

export function safeInlineJson(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function serializePublicCache(cache) {
  return cache.serialize({
    filter(key) {
      return (
        typeof key === "string" &&
        (
          key.startsWith("page:") ||
          key.startsWith("settings:") ||
          key.startsWith("users:list:")
        )
      );
    },
  });
}

export function hydratePublicCache(cache, snapshot) {
  if (!snapshot || !Array.isArray(snapshot.entries)) return;

  cache.hydrate(snapshot);
}
```

---

## **9.2 Server usage**

```js
import createCache from "../../libs/create-cache.js";
import { serializePublicCache, safeInlineJson } from "./cache/ssr.js";

export async function renderHtml() {
  const ssrCache = createCache({
    persist: false,
    broadcast: false,
    staleOnFocus: false,
    staleOnReconnect: false,
  });

  ssrCache.set("page:/", {
    title: "Home",
    content: "Welcome to RawNode",
  });

  const snapshot = serializePublicCache(ssrCache);

  return `
<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <title>RawNode</title>
  </head>
  <body>
    <div id="app"></div>

    <script>
      window.__RAWNODE_CACHE__ = ${safeInlineJson(snapshot)};
    </script>

    <script type="module" src="/assets/app.js"></script>
  </body>
</html>
`;
}
```

---

## **9.3 Client usage**

```js
import { publicCache } from "./cache/caches.js";
import { hydratePublicCache } from "./cache/ssr.js";

hydratePublicCache(publicCache, window.__RAWNODE_CACHE__);
```

> Warning
> Always filter SSR snapshots. Do not serialize private/session data into public HTML.

---

# **10. Step 8 — Debug and Runtime Inspection**

## **10.1 `cache/debug.js`**

```js
// resources/assets/js/reactive/app/cache/debug.js

export function cacheSnapshot(cache) {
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

export function logCacheSnapshot(cache, label = "cache") {
  console.log(`[${label}]`, cacheSnapshot(cache));
}

export function subscribeToCacheDebug(cache, label = "cache") {
  return cache.subscribe(() => true, (event) => {
    console.log(`[${label}:event]`, event);
  });
}
```

---

## **10.2 Use debug helpers**

```js
import { publicCache } from "./cache/caches.js";
import { logCacheSnapshot, subscribeToCacheDebug } from "./cache/debug.js";

logCacheSnapshot(publicCache, "public-cache");

const stopDebug = subscribeToCacheDebug(publicCache, "public-cache");

// Later:
stopDebug();
```

> Tip
> `subscribe()` returns an unsubscribe function. Always call it when the debug listener is no longer needed.

---

# **11. Step 9 — Scroll Restoration Example**

This is a compact production example using normal cache operations.

```js
import { publicCache } from "./cache/caches.js";
import { cacheKeys } from "./cache/keys.js";

export function saveScroll(url) {
  publicCache.set(
    cacheKeys.scroll(url),
    {
      x: window.scrollX,
      y: window.scrollY,
    },
    {
      ttl: 24 * 60 * 60 * 1000,
      tags: ["#scroll"],
    }
  );
}

export function restoreScroll(url) {
  const pos = publicCache.get(cacheKeys.scroll(url));

  if (!pos) return;

  window.scrollTo(pos.x || 0, pos.y || 0);
}
```

Use it around route transitions:

```js
let currentUrl = location.pathname;

export function beforeNavigate() {
  saveScroll(currentUrl);
}

export function afterNavigate(nextUrl) {
  currentUrl = nextUrl;
  restoreScroll(currentUrl);
}
```

---

# **12. Step 10 — Safe Teardown Rules**

`createCache()` does not expose a global `dispose()` method.

So teardown is about cleaning up what **you** create:

| Thing you create               | How to clean up                        |
| ------------------------------ | -------------------------------------- |
| `cache.subscribe(...)`         | call returned `off()`                  |
| `resource.subscribe(...)`      | call returned `off()`                  |
| `resource.refresh()` in flight | call `resource.cancel()` if needed     |
| debug interval/timer           | clear it manually                      |
| app-level effects              | call returned disposer from `effect()` |

## **12.1 Example teardown bag**

```js
export function createDisposables() {
  const list = [];

  return {
    add(dispose) {
      if (typeof dispose === "function") {
        list.push(dispose);
      }

      return dispose;
    },

    run() {
      while (list.length) {
        const dispose = list.pop();

        try {
          dispose();
        } catch {}
      }
    },
  };
}
```

Usage:

```js
const disposables = createDisposables();

disposables.add(
  publicCache.subscribe("user:*", (event) => {
    console.log(event);
  })
);

const userRes = createUserResource(1);

disposables.add(
  userRes.subscribe((snapshot) => {
    console.log(snapshot);
  })
);

// Later:
userRes.cancel();
disposables.run();
```

---

# **13. Full Integration Example**

This final snippet shows the whole flow in a compact form.

```js
import { effect } from "../../libs/reactivity.js";

import { publicCache } from "./cache/caches.js";
import { cacheKeys } from "./cache/keys.js";
import { preloadPage } from "./cache/preload.js";
import { createPageResource } from "./cache/resources.js";
import { hydratePublicCache } from "./cache/ssr.js";

hydratePublicCache(publicCache, window.__RAWNODE_CACHE__);

const pageUrl = location.pathname;
const pageKey = cacheKeys.page(pageUrl);

// Fast path: use cache if available.
const cached = publicCache.get(pageKey);

if (cached !== undefined) {
  renderPage(cached);
} else {
  // Resource path: loading/error/status support.
  const page = createPageResource(pageUrl);

  effect(() => {
    const status = page.status();
    const data = page.data();
    const error = page.error();

    if (status === "loading") {
      renderLoading();
      return;
    }

    if (status === "error") {
      renderError(error);
      return;
    }

    if (data !== undefined) {
      renderPage(data);
    }
  });

  page.refresh("initial").catch(() => {});
}

// Warm next page links.
document.addEventListener("mouseover", (event) => {
  const link = event.target.closest("a[data-preload]");

  if (!link) return;

  const href = link.getAttribute("href");

  if (!href) return;

  preloadPage(href).catch(() => {});
});

function renderLoading() {
  console.log("loading...");
}

function renderError(error) {
  console.error("error:", error);
}

function renderPage(data) {
  console.log("page:", data);
}
```

---

# **14. Final Review Checklist**

A complete production integration should satisfy these requirements.

## **14.1 Keys**

* [ ] All cache keys are generated from `cacheKeys`.
* [ ] Persisted/SSR keys are primitive strings.
* [ ] Tag names are namespaced (`#users`, `#posts`, etc.).

## **14.2 Cache instances**

* [ ] Public and private caches are separate.
* [ ] Public cache uses explicit `persistKey`.
* [ ] Private cache uses `persist: false` and `broadcast: false`.

## **14.3 Fetching**

* [ ] All `prefetch()` calls pass a fetcher.
* [ ] Dedupe interval is intentional.
* [ ] Fetchers handle non-OK HTTP statuses.

## **14.4 Reactivity**

* [ ] UI bindings use `select()` or `resource()`.
* [ ] Imperative reads use `get()` or `peek()` intentionally.
* [ ] Resource `read()` is only used where thrown Promises are acceptable.

## **14.5 SSR**

* [ ] `serialize({ filter })` is used.
* [ ] Inline JSON is escaped.
* [ ] Client hydrates before cache-dependent UI reads.

## **14.6 Operations**

* [ ] `onError` is configured.
* [ ] Debug subscriptions are cleaned up.
* [ ] Persistence namespaces are versioned.
* [ ] Schema changes bump `persistKey`.

---

# **15. Summary**

This chapter showed how to assemble `create-cache.js` into a complete production data layer:

* stable key registry
* public/private caches
* prefetch helpers
* resource handles
* optimistic mutations
* SSR hydration
* debug tools
* teardown discipline

This is the recommended way to use `createCache()` at scale: keep the core cache API small, centralize policy, and wrap it with app-specific modules that make your data model predictable.

---

Reply: **“Begin Chapter 22”** to continue.

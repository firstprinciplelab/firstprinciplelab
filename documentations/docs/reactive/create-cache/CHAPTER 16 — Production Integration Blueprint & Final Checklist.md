# **RawNode Reactive — `resources/assets/js/reactive/libs/create-cache.js` Documentation**

## **CHAPTER 16 — Production Integration Blueprint & Final Checklist**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter turns everything documented so far into a **production-ready integration plan**.

You now know the API, options, lifecycle, recipes, security model, and compatibility behavior. This chapter answers the final practical question:

> **“How should I actually wire `createCache()` into a real RawNode Reactive application?”**

You’ll learn how to build:

* A shared app cache module
* Separate public/private caches
* A stable key registry
* SSR-safe snapshot boundaries
* Production instrumentation
* Safe defaults for persistence, SWR, and cross-tab sync
* A final “ship checklist” for production deployments

---

# **2. Recommended Production Architecture**

For most applications, do **not** create cache instances randomly throughout the codebase.

Instead, create one or more **central cache modules** and import them where needed.

## **2.1 Recommended file layout**

```txt
resources/
  assets/
    js/
      reactive/
        libs/
          create-cache.js
          reactivity.js
        app/
          cache/
            keys.js
            public-cache.js
            private-cache.js
            preload.js
            telemetry.js
```

This keeps your cache policy centralized and avoids accidental differences between features.

---

# **3. Create a Stable Key Registry**

A production cache needs predictable keys.

Avoid scattering string literals like `"user:" + id` across your app. Put key creation in one place.

## **3.1 `keys.js`**

```js
// resources/assets/js/reactive/app/cache/keys.js

export const cacheKeys = Object.freeze({
  page(url) {
    return `page:${url}`;
  },

  user(id) {
    return `user:${String(id)}`;
  },

  userList(params = {}) {
    const page = params.page || 1;
    const q = params.q || "";
    return `users:list:page=${page}:q=${encodeURIComponent(q)}`;
  },

  session() {
    return "session";
  },

  scroll(url) {
    return `scroll:${url}`;
  },

  settings(scope = "global") {
    return `settings:${scope}`;
  },
});
```

### Why this matters

Stable key factories give you:

* predictable invalidation
* safer SSR snapshots
* easier debugging
* fewer accidental hash collisions
* cleaner migration when key schemas change

> Tip
> Prefer primitive string keys for anything that may be persisted, serialized, hydrated, or inspected with `keys()`.

---

# **4. Split Public and Private Cache Data**

The safest production architecture is **two caches**:

1. **Public cache**
   Can be persisted, serialized, and broadcast between tabs.

2. **Private cache**
   Memory-only. No persistence. No broadcast. No SSR embedding unless explicitly safe.

---

## **4.1 `public-cache.js`**

```js
// resources/assets/js/reactive/app/cache/public-cache.js

import createCache from "../../libs/create-cache.js";

export const publicCache = createCache({
  ttl: 30_000,
  swr: 120_000,

  persist: true,
  persistKey: "rawnode:public-cache:v1",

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
```

### Use this cache for

* public page data
* product catalogs
* anonymous content
* navigation payloads
* non-sensitive settings
* SSR-hydratable data

---

## **4.2 `private-cache.js`**

```js
// resources/assets/js/reactive/app/cache/private-cache.js

import createCache from "../../libs/create-cache.js";

export const privateCache = createCache({
  ttl: 5_000,
  swr: 30_000,

  persist: false,
  broadcast: false,

  staleOnFocus: true,
  staleOnReconnect: true,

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

### Use this cache for

* authenticated session-derived data
* role/permission lookups
* user-specific private views
* short-lived sensitive-ish UI state

> Warning
> Do not store access tokens, refresh tokens, API secrets, or CSRF secrets in either cache. Use secure server/session mechanisms for that.

---

# **5. Add Production Telemetry Without Polluting App Logic**

Plugins are the cleanest way to instrument cache behavior.

## **5.1 `telemetry.js`**

```js
// resources/assets/js/reactive/app/cache/telemetry.js

export function createCacheTelemetryPlugin(name = "cache-telemetry") {
  let hits = 0;
  let misses = 0;
  let fetches = 0;
  let errors = 0;

  return {
    name,

    onHit() {
      hits++;
    },

    onMiss() {
      misses++;
    },

    onFetchStart() {
      fetches++;
    },

    onError() {
      errors++;
    },

    report() {
      const totalReads = hits + misses;

      return {
        hits,
        misses,
        hitRate: totalReads ? hits / totalReads : 0,
        fetches,
        errors,
      };
    },
  };
}
```

## **5.2 Use telemetry in a cache**

```js
import createCache from "../../libs/create-cache.js";
import { createCacheTelemetryPlugin } from "./telemetry.js";

export const telemetry = createCacheTelemetryPlugin("public-cache");

export const publicCache = createCache({
  ttl: 30_000,
  swr: 120_000,
  persist: true,
  persistKey: "rawnode:public-cache:v1",
  broadcast: true,
  plugins: [telemetry],
});
```

## **5.3 Inspect telemetry**

```js
import { telemetry } from "./public-cache.js";

console.log(telemetry.report());
```

> Note
> Plugin methods are observational. Returning `false` from a hook can stop later plugins for that hook, but it does not cancel cache operations.

---

# **6. Build a Shared Preload Layer**

A preload layer centralizes fetch logic and prevents each view/controller from reinventing `prefetch()` calls.

## **6.1 `preload.js`**

```js
// resources/assets/js/reactive/app/cache/preload.js

import { publicCache } from "./public-cache.js";
import { cacheKeys } from "./keys.js";

async function fetchJson(url, signal) {
  const res = await fetch(url, { signal });

  if (!res.ok) {
    throw new Error(`HTTP_${res.status}`);
  }

  return res.json();
}

export function preloadPage(url) {
  return publicCache.prefetch(
    cacheKeys.page(url),
    (signal) => fetchJson(url, signal),
    {
      reason: "page-preload",
      ttl: 30_000,
    }
  );
}

export function preloadUser(id) {
  return publicCache.prefetch(
    cacheKeys.user(id),
    (signal) => fetchJson(`/api/users/${encodeURIComponent(id)}`, signal),
    {
      reason: "user-preload",
      ttl: 60_000,
    }
  );
}
```

## **6.2 Use preload in navigation**

```js
import { preloadPage } from "./cache/preload.js";
import { publicCache } from "./cache/public-cache.js";
import { cacheKeys } from "./cache/keys.js";

export async function navigate(url) {
  const key = cacheKeys.page(url);

  const cached = publicCache.get(key);
  if (cached !== undefined) {
    renderPage(cached);

    // Optional: warm in background.
    preloadPage(url).catch(() => {});
    return;
  }

  const data = await preloadPage(url);
  renderPage(data);
}

function renderPage(data) {
  console.log("render page", data);
}
```

---

# **7. Production SSR Boundary**

SSR should serialize only data that is safe to expose to the browser.

## **7.1 Safe snapshot helper**

```js
// resources/assets/js/reactive/app/cache/ssr-snapshot.js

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
```

## **7.2 Server render example**

```js
import { createCache } from "../../libs/create-cache.js";
import { serializePublicCache, safeInlineJson } from "./ssr-snapshot.js";

export async function renderHtml() {
  const cache = createCache({
    persist: false,
    broadcast: false,
    staleOnFocus: false,
    staleOnReconnect: false,
  });

  cache.set("page:/", { title: "Home", content: "Welcome" });

  const snap = serializePublicCache(cache);

  return `
<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <title>RawNode App</title>
  </head>
  <body>
    <div id="app"></div>

    <script>
      window.__RAWNODE_PUBLIC_CACHE__ = ${safeInlineJson(snap)};
    </script>

    <script type="module" src="/assets/app.js"></script>
  </body>
</html>
`;
}
```

## **7.3 Client hydration**

```js
import { publicCache } from "./cache/public-cache.js";

if (window.__RAWNODE_PUBLIC_CACHE__) {
  publicCache.hydrate(window.__RAWNODE_PUBLIC_CACHE__);
}
```

> Warning
> Never serialize private session data into HTML unless you are certain it is intended for the current client and safe to expose to browser JavaScript.

---

# **8. Production Resource Pattern**

Use `cache.resource()` when you want fetch lifecycle state.

## **8.1 User profile resource**

```js
import { publicCache } from "./cache/public-cache.js";
import { cacheKeys } from "./cache/keys.js";

export function createUserResource(id) {
  const key = cacheKeys.user(id);

  return publicCache.resource(
    async (signal) => {
      const res = await fetch(`/api/users/${encodeURIComponent(id)}`, { signal });
      if (!res.ok) throw new Error(`HTTP_${res.status}`);
      return res.json();
    },
    {
      key,
      ttl: 60_000,
    }
  );
}
```

## **8.2 Consume without Suspense**

```js
import { effect } from "../libs/reactivity.js";
import { createUserResource } from "./createUserResource.js";

const user = createUserResource(1);

effect(() => {
  console.log("status:", user.status());
  console.log("data:", user.data());
  console.log("error:", user.error());
});

user.refresh("initial").catch(() => {});
```

## **8.3 Consume with Suspense-style `read()`**

```js
const user = createUserResource(1);

function render() {
  try {
    const data = user.read();
    console.log("render user", data);
  } catch (thrown) {
    if (thrown && typeof thrown.then === "function") {
      console.log("loading...");
      thrown.then(render, render);
      return;
    }

    console.error("resource error", thrown);
  }
}

render();
```

> Note
> `read()` intentionally throws a Promise while loading. Use `data()` and `status()` if you prefer non-throwing control flow.

---

# **9. Production Mutation Pattern**

Use `mutate()` for optimistic UI, but keep conflict behavior explicit.

## **9.1 Server-wins optimistic update**

```js
import { publicCache } from "./cache/public-cache.js";
import { cacheKeys } from "./cache/keys.js";

export async function updateUserName(id, displayName) {
  const key = cacheKeys.user(id);

  return publicCache.mutate(
    key,
    (prev) => ({
      ...(prev || { id }),
      displayName,
    }),
    {
      conflict: "server-wins",
      rollbackOnError: true,

      remote: async (optimistic) => {
        const res = await fetch(`/api/users/${encodeURIComponent(id)}`, {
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
}
```

## **9.2 Merge conflict policy**

```js
await publicCache.mutate(
  "user:1",
  (prev) => ({ ...prev, localDraft: true }),
  {
    conflict: "merge",

    merge(prev, optimistic, serverValue) {
      return {
        ...serverValue,
        localDraft: optimistic.localDraft,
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

> Warning
> `offline.queue: true` does not, by itself, guarantee remote replay. The queued job is `kind: "custom"` and requires an application-level dispatcher integration outside this cache facade.

---

# **10. Production Invalidation Strategy**

Good invalidation is predictable and namespaced.

## **10.1 Use tag namespaces**

```js
publicCache.set("user:1", { id: 1, name: "Ada" }, {
  tags: ["#users", "#user:1"],
});

publicCache.set("users:list:page=1:q=", [{ id: 1 }], {
  tags: ["#users", "#users:list"],
});
```

## **10.2 Invalidate after mutation**

```js
await updateUserName(1, "Ada Lovelace");

// Invalidate the user detail and any list entries.
publicCache.invalidate("#user:1");
publicCache.invalidate("#users:list");
```

> Tip
> Prefix tags with `#` or `tag:` so they do not collide with real cache keys.

---

# **11. Production Debug Overlay Example**

You can expose a lightweight cache dashboard during development.

```js
import { effect } from "../../libs/reactivity.js";
import { publicCache } from "./public-cache.js";

export function mountCacheDebug(el) {
  if (!el) return () => {};

  return effect(() => {
    const stats = publicCache.stats;
    const policy = publicCache.policy.value();

    el.textContent = JSON.stringify(
      {
        policy,
        size: publicCache.size(),
        keys: publicCache.keys()(),
        hits: stats.hits(),
        misses: stats.misses(),
        inflight: stats.inflight(),
        revalidations: stats.revalidations(),
        evictions: stats.evictions(),
        expirations: stats.expirations(),
        bytes: stats.bytes(),
      },
      null,
      2
    );
  });
}
```

HTML:

```html
<pre id="cache-debug"></pre>

<script type="module">
  import { mountCacheDebug } from "./cache/mountCacheDebug.js";

  mountCacheDebug(document.querySelector("#cache-debug"));
</script>
```

> Note
> This reads cache values and keys. Keep debug overlays out of production if the data may be sensitive.

---

# **12. Production Configuration Presets**

## **12.1 Small widget / memory-only**

```js
const cache = createCache({
  ttl: 0,
  swr: 0,
  persist: false,
  broadcast: false,
  staleOnFocus: false,
  staleOnReconnect: false,
  maxSize: 200,
});
```

Use for:

* isolated widgets
* small interactive components
* no SSR cache sharing

---

## **12.2 Standard SPA / SDSPA cache**

```js
const cache = createCache({
  ttl: 30_000,
  swr: 120_000,
  persist: true,
  persistKey: "app:public-cache:v1",
  broadcast: true,
  maxSize: 2_000,
  dedupeInterval: 250,
  schedule: { mode: "idle", sliceMs: 10 },
});
```

Use for:

* navigation data
* public API responses
* route preloading
* multi-tab consistency

---

## **12.3 SSR-only request cache**

```js
const cache = createCache({
  ttl: 0,
  swr: 0,
  persist: false,
  broadcast: false,
  staleOnFocus: false,
  staleOnReconnect: false,
  offline: { queue: false },
});
```

Use for:

* server render request scope
* avoiding duplicate fetches during one SSR pass
* producing a filtered snapshot

---

# **13. Final Production Checklist**

Before shipping `createCache()` in production, verify each item.

## **13.1 Configuration**

* [ ] `persistKey` is unique and versioned if persistence is enabled.
* [ ] `broadcast` is enabled only for data safe to share between tabs.
* [ ] `persist` is disabled for private/sensitive data.
* [ ] `ttl` and `swr` values match the actual freshness needs of the app.
* [ ] `staleOnFocus` and `staleOnReconnect` are intentional.
* [ ] `maxSize` is realistic for the application.
* [ ] `maxBytes` is treated as an estimate, not a strict memory quota.

---

## **13.2 Keying**

* [ ] Key factories are centralized.
* [ ] Keys intended for SSR/persistence are primitive strings.
* [ ] Object keys are avoided unless `hash` and `keyEq` are deliberately aligned.
* [ ] Tag names cannot collide with real keys.

---

## **13.3 SSR / Hydration**

* [ ] `serialize({ filter })` is used instead of serializing everything.
* [ ] Inline JSON is escaped before embedding into HTML.
* [ ] Private/session data is not serialized into public HTML.
* [ ] Client hydration happens before components attempt to read cached SSR data.

---

## **13.4 Observability**

* [ ] `onError` is provided and redacts sensitive data.
* [ ] Plugin telemetry does not log full private values.
* [ ] `cache.subscribe()` is used during debugging to verify event flow.
* [ ] `stats.inflight()`, `stats.hits()`, and `stats.misses()` are monitored during development.

---

## **13.5 Mutation Safety**

* [ ] `mutate()` conflict policy is explicit.
* [ ] `rollbackOnError` behavior is intentional.
* [ ] Remote mutation errors are surfaced to the UI.
* [ ] Offline queue behavior is not assumed to replay automatically unless app-level dispatch exists.

---

# **14. Summary**

A production-quality `createCache()` integration usually has:

* **central cache modules**
* **stable key factories**
* **separate public/private caches**
* **safe SSR snapshot filtering**
* **explicit persistence and broadcast policy**
* **structured telemetry**
* **clear invalidation strategy**
* **explicit mutation conflict handling**

Used this way, `createCache.js` becomes more than a cache helper. It becomes a reliable, observable, SSR-aware, SWR-friendly data layer for RawNode Reactive applications.

---

Reply: **“Begin Chapter 17”** to continue.

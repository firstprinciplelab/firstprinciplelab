# **RawNode Reactive — `resources/assets/js/reactive/libs/resource.js` Documentation**

## **CHAPTER 18 — Production Integration Playbook**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **18.1 Purpose of This Chapter**

This chapter brings everything together into a practical **production integration playbook**.

By now, you’ve seen:

* the Resource API,
* cache delegation,
* SWR behavior,
* retry/dedupe,
* plugins,
* SSR/hydration,
* testing,
* migration,
* and debugging.

This chapter answers the final architecture question:

> “How should I actually wire `resource.js` into a real RawNode Reactive application?”

The answer is simple:

1. Create an **app-level cache**.
2. Create **domain-level resources** with stable keys.
3. Keep fetchers **abort-aware**.
4. Use resources in views/controllers through signals.
5. Serialize/hydrate through the cache, not through resource instances.
6. Dispose only short-lived resources.
7. Instrument globally with plugins.

---

# **18.2 Recommended Production Architecture**

The best production shape is:

```txt
Application Boot
│
├─ create appCache
│
├─ install optional resource plugins
│
├─ define domain resources
│   ├─ userResource
│   ├─ postsResource
│   ├─ settingsResource
│   └─ notificationsResource
│
├─ hydrate appCache from SSR snapshot
│
├─ controllers/views call:
│   ├─ resource.load(params)
│   ├─ resource.refresh()
│   ├─ resource.mutate(...)
│   └─ resource.select(...)
│
└─ app shutdown / view teardown:
    └─ dispose short-lived resources only
```

The important idea:

> **Resources should usually be domain singletons or view-scoped handles backed by a shared cache—not throwaway fetch wrappers created repeatedly.**

---

# **18.3 App-Level Cache Pattern**

## **18.3.1 Why this is the recommended foundation**

`resource()` creates a cache automatically when you do not pass one. That is convenient, but production apps usually need:

* one SSR snapshot boundary,
* one persistence namespace,
* one invalidation surface,
* predictable LRU behavior,
* shared mutation results,
* shared prefetching,
* centralized stats,
* consistent TTL/SWR policy.

So create your cache once.

## **18.3.2 Recommended app cache module**

```js
// app-cache.js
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

## **18.3.3 Notes**

* `ttl` and `swr` define the default cache policy.
* Individual resources can still pass their own `ttl` / `swr`.
* `dedupeInterval` acts as a fallback for resource dedupe if `opts.dedupeWindow` is not provided.
* `schedule` controls cache-level non-blocking behavior.
* `persist` should be enabled only when you intentionally want browser storage.

> Tip
> For user-private data, keep `persist: false` unless you have a clear privacy and logout-clearing strategy.

---

# **18.4 Domain Resource Modules**

A clean RawNode Reactive app should define resources by domain.

Instead of scattering fetch logic across views:

```js
// ❌ Avoid this in many places
const user = resource(fetchUser, { key: "user" });
```

Create a stable module:

```js
// resources/user.resource.js
import { resource } from "../libs/resource.js";
import { appCache } from "../app-cache.js";

export const userResource = resource(
  async (id, { signal, ctx }) => {
    const r = await fetch(`/api/users/${encodeURIComponent(id)}`, {
      signal,
      credentials: "same-origin",
      headers: {
        "X-Requested-With": "RawNodeReactive",
        ...(ctx?.headers || {}),
      },
    });

    if (!r.ok) {
      throw new Error(`Failed to load user ${id}: HTTP ${r.status}`);
    }

    return r.json();
  },
  {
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
  }
);
```

This gives every user detail view:

* the same cache slot for the same user,
* stable dedupe,
* abort support,
* consistent error behavior,
* shared optimistic mutation capability.

---

# **18.5 Controller Integration Pattern**

In RawNode’s opinionated mode, controllers can treat resources as reactive data services.

## **18.5.1 Example controller-style usage**

```js
// UserController.js
import { effect } from "../libs/effect-shim.js";
import { userResource } from "../resources/user.resource.js";

export function mountUserController({ userId, outlet }) {
  let disposed = false;

  userResource.load(userId).catch(() => {
    // UI reacts through signals; this catch prevents unhandled rejection.
  });

  const stop = effect(() => {
    if (disposed) return;

    const status = userResource.status();
    const data = userResource.data();
    const error = userResource.error();

    if (status === "loading") {
      outlet.textContent = "Loading user…";
      return;
    }

    if (status === "error") {
      outlet.textContent = `Failed: ${String(error?.message || error)}`;
      return;
    }

    if (data) {
      outlet.textContent = `Hello, ${data.name}`;
      return;
    }

    outlet.textContent = "No user loaded.";
  });

  return () => {
    disposed = true;
    stop();

    // Do not dispose shared singleton resources unless this controller owns them.
    // userResource.dispose(); // usually NOT for shared domain resources
  };
}
```

## **18.5.2 Why this pattern works**

* The controller starts the async lifecycle with `load(userId)`.
* The view reacts to `status()`, `data()`, and `error()`.
* Cleanup stops the view effect.
* The resource remains available globally if it is a domain singleton.

> Warning
> Only call `resource.dispose()` if the resource instance is truly view-scoped and should no longer exist. Do not dispose shared app/domain resources during normal route changes.

---

# **18.6 View Integration Pattern**

A view should not need to know about caching, retry, dedupe, or abort internals. It should read signals and call resource controls.

## **18.6.1 Example view helper**

```js
import { effect } from "./effect-shim.js";

export function bindResourceList(res, container, renderItem) {
  return effect(() => {
    const status = res.status();
    const error = res.error();
    const data = res.data();

    if (status === "loading") {
      container.textContent = "Loading…";
      return;
    }

    if (status === "error") {
      container.textContent = `Error: ${String(error?.message || error)}`;
      return;
    }

    if (!Array.isArray(data)) {
      container.textContent = "No items.";
      return;
    }

    container.textContent = "";

    for (const item of data) {
      container.appendChild(renderItem(item));
    }
  });
}
```

## **18.6.2 Usage**

```js
import { resource } from "./resource.js";
import { appCache } from "./app-cache.js";
import { bindResourceList } from "./bindResourceList.js";

const postsResource = resource(
  async (_params, { signal }) => {
    const r = await fetch("/api/posts", { signal });
    if (!r.ok) throw new Error("Failed to load posts");
    return r.json();
  },
  {
    cache: appCache,
    key: "posts:index",
    ttl: 20_000,
    swr: true,
  }
);

const stop = bindResourceList(
  postsResource,
  document.querySelector("#posts"),
  (post) => {
    const li = document.createElement("li");
    li.textContent = post.title;
    return li;
  }
);

postsResource.refresh().catch(() => {});
```

## **18.6.3 Best practice**

Keep views simple:

* read signals,
* call controls,
* render states.

Do not duplicate retry, stale, or cache policy logic in view code.

---

# **18.7 Router / Navigation Integration Pattern**

When used with a router, resources are usually loaded on route entry.

## **18.7.1 Route loader pattern**

```js
import { userResource } from "./resources/user.resource.js";

export async function enterUserRoute(ctx) {
  const id = ctx.params.id;

  try {
    await userResource.load(id);
  } catch {
    // Let the route view react to userResource.status() === "error".
  }
}
```

## **18.7.2 Route prefetch pattern**

```js
import { userResource } from "./resources/user.resource.js";

export function prefetchUserRoute(id) {
  // load() changes params/key and performs a refresh.
  // For a pure prefetch of a different key, prefer an app-level cache prefetch
  // or a dedicated resource instance for that key.
  return userResource.load(id).catch(() => {});
}
```

## **18.7.3 Safer route prefetch with app cache**

When prefetching a route that may not be entered, it can be cleaner to use the shared cache directly:

```js
import { appCache } from "./app-cache.js";

export function prefetchUser(id) {
  return appCache.prefetch(
    `user:${id}`,
    async (signal) => {
      const r = await fetch(`/api/users/${encodeURIComponent(id)}`, { signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    },
    {
      ttl: 30_000,
      reason: "route-prefetch",
    }
  );
}
```

## **18.7.4 Why cache-level prefetch is often better**

`resource.prefetch()` only prefetches the **currently bound key**.

For prefetching future route keys:

* use `cache.prefetch(key, fetcher, opts)`, or
* create a dedicated resource for that key.

---

# **18.8 SSR / Hydration Integration Pattern**

## **18.8.1 Server-side flow**

Use your app-level cache as the source of truth.

```js
// server-data.js
import { createCache } from "./create-cache.js";
import { resource } from "./resource.js";

export async function prepareServerData(routeParams) {
  const cache = createCache({
    ttl: 30_000,
    swr: 30_000,
    persist: false,
  });

  const user = resource(
    async (id, { signal }) => {
      const r = await fetch(`https://example.com/api/users/${id}`, { signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    },
    {
      cache,
      key: (id = "unset") => `user:${id}`,
    }
  );

  await user.load(routeParams.id);

  return {
    snapshot: cache.serialize(),
  };
}
```

## **18.8.2 Client-side flow**

```js
// client-hydrate.js
import { createCache } from "./create-cache.js";
import { rehydrate, resource } from "./resource.js";

export const appCache = createCache({
  ttl: 30_000,
  swr: 30_000,
  persist: false,
});

const raw = document.querySelector("#__RNR_CACHE__")?.textContent;

if (raw) {
  rehydrate(appCache, JSON.parse(raw), {
    revalidateOnHydrate: true,
  });
}

export const userResource = resource(fetchUser, {
  cache: appCache,
  key: (id = "unset") => `user:${id}`,
});
```

## **18.8.3 Safe HTML embedding**

```html
<script type="application/json" id="__RNR_CACHE__">
{"v":1,"entries":[]}
</script>
```

## **18.8.4 Important rule**

Do **not** rely on:

```js
dehydrate(userResource)
```

for production SSR extraction. The resource instance does not expose its internal cache. Use:

```js
cache.serialize()
```

from your app-level cache.

---

# **18.9 Multi-Tenant / Authenticated App Pattern**

If your app has multiple tenants, users, locales, or auth scopes, keys must include that scope.

## **18.9.1 Unsafe key**

```js
const settings = resource(fetchSettings, {
  cache: appCache,
  key: "settings",
});
```

This can mix data if the same page lifetime switches tenant/user.

## **18.9.2 Safe scoped key**

```js
const settings = resource(fetchSettings, {
  cache: appCache,
  key: ({ tenantId = "none", userId = "anon" } = {}) =>
    `tenant:${tenantId}:user:${userId}:settings`,
});
```

Usage:

```js
await settings.load({
  tenantId: currentTenantId,
  userId: currentUserId,
});
```

## **18.9.3 Logout cleanup**

On logout or account switch:

```js
appCache.clear("all");
```

If you use persistence, clearing the cache on logout is essential.

> Warning
> Do not put raw access tokens or sensitive secrets into resource keys. Keys can appear in logs, plugin payloads, persistence metadata, and debugging output.

---

# **18.10 Optimistic Mutation Integration Pattern**

## **18.10.1 Domain action wrapper**

Instead of calling `mutate()` directly from many UI components, wrap it in a domain action:

```js
// resources/post.resource.js
import { resource } from "../libs/resource.js";
import { appCache } from "../app-cache.js";

export const postResource = resource(fetchPost, {
  cache: appCache,
  key: (id = "unset") => `post:${id}`,
});

export async function likeCurrentPost() {
  return postResource.mutate(
    (prev) => ({
      ...prev,
      liked: true,
      likes: (prev?.likes || 0) + 1,
    }),
    {
      remote: async (optimistic) => {
        const r = await fetch(`/api/posts/${optimistic.id}/like`, {
          method: "POST",
          credentials: "same-origin",
        });

        if (!r.ok) throw new Error("Like failed");

        return r.json();
      },
      rollbackOnError: true,
      conflict: "server-wins",
    }
  );
}
```

## **18.10.2 Why wrap mutations**

A domain action centralizes:

* optimistic shape,
* remote endpoint,
* rollback policy,
* conflict policy,
* error handling.

That makes UI code simple:

```js
button.addEventListener("click", () => {
  likeCurrentPost().catch((e) => {
    console.warn("Could not like post:", e);
  });
});
```

---

# **18.11 Observability Integration Pattern**

## **18.11.1 Install a global plugin at boot**

```js
// resource-observability.js
import { useResourcePlugin } from "./resource.js";

export function installResourceObservability() {
  const starts = new Map();

  return useResourcePlugin({
    onRequestStart({ key, reason }) {
      starts.set(key, performance.now());
      console.debug("[resource:start]", key, reason);
    },

    onRequestEnd({ key }) {
      const start = starts.get(key);
      starts.delete(key);

      const duration = start == null ? null : performance.now() - start;

      console.debug("[resource:end]", key, {
        durationMs: duration == null ? null : Math.round(duration),
      });
    },

    onResourceEvent({ name, key, payload }) {
      if (name === "error") {
        console.warn("[resource:error]", key, payload.error);
      }
    },

    onDispose({ key }) {
      starts.delete(key);
      console.debug("[resource:dispose]", key);
    },
  });
}
```

## **18.11.2 Boot usage**

```js
import { installResourceObservability } from "./resource-observability.js";

const uninstallResourceObservability = installResourceObservability();

// optional on app teardown:
// uninstallResourceObservability();
```

## **18.11.3 Best practice**

Keep plugin work tiny. If you need to send metrics to a server, buffer them and flush later.

---

# **18.12 Production Presets**

## **18.12.1 Default app preset**

```js
export const appCacheOptions = {
  ttl: 30_000,
  swr: 30_000,
  maxSize: 2000,
  dedupeInterval: 250,
  staleOnFocus: true,
  staleOnReconnect: true,
  persist: false,
  schedule: {
    mode: "raf",
    sliceMs: 8,
  },
};
```

## **18.12.2 Public catalog / mostly-static data**

```js
export const catalogResourceOptions = {
  ttl: 5 * 60_000,
  swr: 10 * 60_000,
  retry: {
    attempts: 2,
    backoff: "jitter",
    baseDelayMs: 300,
    maxDelayMs: 2_000,
  },
};
```

## **18.12.3 Private user data**

```js
export const privateResourceOptions = {
  ttl: 15_000,
  swr: 30_000,
  persist: false,
  retry: {
    attempts: 1,
  },
};
```

## **18.12.4 Background telemetry / low-priority data**

```js
export const backgroundResourceOptions = {
  ttl: 60_000,
  swr: true,
  priority: "low",
  schedule: {
    mode: "idle",
    sliceMs: 10,
  },
};
```

---

# **18.13 Final Production Checklist**

Use this checklist before shipping a feature built on `resource.js`.

## **18.13.1 Resource design**

* ✅ Every resource has an explicit `key`.
* ✅ Parameterized resources include params in the key.
* ✅ Domain resources share the app cache.
* ✅ Keys do not include secrets.
* ✅ Long-lived resources are created once.

## **18.13.2 Fetcher design**

* ✅ Fetcher accepts `(params, { signal, ctx })`.
* ✅ Fetcher passes `signal` into `fetch()` or equivalent.
* ✅ Fetcher throws meaningful errors.
* ✅ Fetcher does not silently swallow real failures.
* ✅ Abort behavior is intentionally handled.

## **18.13.3 Cache design**

* ✅ App owns a shared cache.
* ✅ SSR uses `cache.serialize()`.
* ✅ Hydration uses `rehydrate(cache, snap)`.
* ✅ Persistence is disabled unless intentionally needed.
* ✅ Logout/account switching clears persisted/private data.

## **18.13.4 UI design**

* ✅ UI handles `"idle"`.
* ✅ UI handles `"loading"`.
* ✅ UI handles `"refreshing"` without clearing last-good data unnecessarily.
* ✅ UI handles `"ready"`.
* ✅ UI handles `"error"`.
* ✅ UI uses `isStale()` instead of expecting `status() === "stale"`.

## **18.13.5 Lifecycle design**

* ✅ View-scoped resources call `dispose()`.
* ✅ Shared domain resources are not disposed during normal navigation.
* ✅ Plugins are uninstalled in tests or devtools teardown.
* ✅ Per-resource focus/reconnect options are avoided unless lifecycle is controlled.

## **18.13.6 Observability**

* ✅ Important resources emit logs/metrics through plugins.
* ✅ Event payloads are not logged with sensitive values in production.
* ✅ Error aggregation accounts for abort errors if fetchers expose them.

---

# **18.14 Summary**

The production-ready pattern for `resource.js` is:

```txt
shared app cache
+ explicit domain keys
+ abort-aware fetchers
+ reactive UI reads
+ cache-based SSR hydration
+ plugin-based observability
+ careful lifecycle cleanup
```

This keeps the module’s strongest guarantees intact:

* cache-backed reuse,
* deduped refreshes,
* SWR-style last-good data,
* reactive state,
* non-blocking event fan-out,
* and app-wide integration without external dependencies.

When used this way, `resource.js` becomes the stable async-data backbone of RawNode Reactive applications.

---

Reply: **“Begin Chapter 19”** to continue.

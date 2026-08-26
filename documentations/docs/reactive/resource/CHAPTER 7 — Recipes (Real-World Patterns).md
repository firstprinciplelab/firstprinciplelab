# **RawNode Reactive — `resources/assets/js/reactive/libs/resource.js` Documentation**

## **CHAPTER 7 — Recipes (Real-World Patterns)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Gives You**

This chapter is a **cookbook**: real-world patterns for `resource()` that you can drop into production.

You’ll learn how to:

* Fetch data safely with aborts + retries
* Keep UI responsive with SWR, “last good value”, and background refresh
* Share a cache across multiple resources (and across multiple parts of your UI)
* Prefetch intelligently
* Do optimistic updates (`mutate`) without tearing your UI
* Integrate Suspense-style reads with `get()`
* Instrument resources with **per-resource events** and **global plugins**
* Do SSR/hydration seeding the way this module actually supports

> Note
> These recipes are written strictly from the module’s real behavior. If a feature is declared in options but not wired in code (e.g. `transform`, `abortable`, `revalidateOnVisibility`), it is not used in these recipes.

---

# **2. Recipe Index**

|  # | Recipe                                                  | Best For                                               |
| -: | ------------------------------------------------------- | ------------------------------------------------------ |
|  1 | Basic “fetch + render”                                  | Simple pages and widgets                               |
|  2 | Parameterized fetch via `load()` + stable keys          | Lists, detail views, query-based UI                    |
|  3 | Shared cache across resources                           | Multi-component apps, SSR/hydration, dedupe            |
|  4 | Stale-While-Revalidate (SWR)                            | Fast UIs with freshness guarantees                     |
|  5 | Prefetch without UI jank                                | Hover/intent prefetch, warm cache                      |
|  6 | Optimistic updates with `mutate()`                      | Forms, toggles, “like” buttons, offline-friendly flows |
|  7 | Cancellation + superseding inflight requests            | Search boxes, typeahead, rapid route changes           |
|  8 | Suspense-style `get()` integration                      | Suspense-aware renderers, async boundaries             |
|  9 | Instrumentation: `.on()` events + `useResourcePlugin()` | Logging, metrics, tracing, devtools                    |
| 10 | SSR/hydration seeding (realistic approach)              | SSR apps, initial payloads                             |

---

# **3. Recipe 1 — Basic “Fetch + Render” (Manual Refresh)**

## Scenario

You want a resource that fetches data and renders it in the DOM. You explicitly call `refresh()` (or `load()`).

## Code (copy/paste)

```js
import { resource } from "./resource.js";
import { effect } from "./effect-shim.js";

const user = resource(
  async (id, { signal } = {}) => {
    const r = await fetch(`/api/users/${id}`, { signal });
    if (!r.ok) throw new Error(`Failed: ${r.status}`);
    return r.json();
  },
  {
    // No ttl/swr here — simplest possible
  }
);

// Kick off the first request
user.load(42).catch(console.error);

// Render status + data reactively
effect(() => {
  const st = user.status();
  const el = document.querySelector("#out");

  if (!el) return;

  if (st === "loading") {
    el.textContent = "Loading…";
    return;
  }

  if (st === "error") {
    el.textContent = `Error: ${String(user.error()?.message || user.error())}`;
    return;
  }

  // "ready" or "refreshing"
  const u = user.data();
  el.textContent = u ? `Hello, ${u.name}` : "No data yet.";
});
```

## What’s happening (confirmed behavior)

* `load(42)` sets internal `_params` and switches the cache key (derived from args), then calls `refresh({ reason: "load" })`.
* `refresh()` sets `status` to:

  * `"loading"` if `data()` is currently `undefined`
  * `"refreshing"` if there is already a value
* When the fetch resolves, the value is written-through to cache, and the resource mirrors the cache’s `data()` into its own `data` signal.

## Gotchas / best practices

* Your fetcher should accept `(params, { signal })` and pass `signal` into `fetch()` so cancellation works.
* Prefer rendering based on `status()` rather than guessing based on `data()`.

---

# **4. Recipe 2 — Parameterized Resource With Stable Keys**

## Scenario

You have an input (search query, ID, filters). You want:

* A **stable cache key** per param-set
* Seamless switching (keep last good value while new fetch happens)

You can do this either with:

* `load(...args)` (built-in legacy but still supported)
* `opts.key(...args)` for a more explicit key strategy

## Code: use `opts.key(...)` for explicit key strings

```js
import { resource } from "./resource.js";
import { signal, effect } from "./effect-shim.js";

const q = signal("");

// IMPORTANT: key() is called once at resource creation with no args.
// So give defaults to avoid "undefined" keys.
const search = resource(
  async (query, { signal } = {}) => {
    const r = await fetch(`/api/search?q=${encodeURIComponent(query || "")}`, { signal });
    if (!r.ok) throw new Error("Search failed");
    return r.json();
  },
  {
    key: (query = "") => `search:${query.trim().toLowerCase()}`,
  }
);

// When q changes, load new query
effect(() => {
  const query = q();
  search.load(query).catch(() => {});
});
```

## Explanation

* `key(...)` is used by `load()` to compute the key string.
* When the key changes:

  * The resource cancels the old cache handle (if possible)
  * Rebinds to the new key in the shared cache
  * Keeps `data()` stable until new data arrives (SWR-ish “last good” behavior)

## Gotchas / best practices

* **✅ Confirmed:** `opts.key` can be a function or a string.
* **✅ Confirmed:** If `opts.key` is a function, it is called immediately at creation with no args.

  > Tip
  > Always give default parameters: `key: (q = "") => ...`
* If you rely on the default keying (no `opts.key`), the key is derived by a stable stringify of args. That’s fine, but you’ll get keys like `"default"` / `[...]` / `{...}` strings.

---

# **5. Recipe 3 — Shared Cache Across Many Resources**

## Scenario

You want multiple resources to share:

* The same cached data
* The same TTL/SWR policy
* Dedupe behavior
* A single SSR/hydration boundary

## Code (shared cache)

```js
import { resource } from "./resource.js";
import createCache from "./create-cache.js";

const cache = createCache({
  ttl: 30_000,   // cache policy default (resource can override per-key ttl)
  swr: 60_000,   // allow serving stale for 60s while revalidating
  maxSize: 2000,
  dedupeInterval: 200,
});

const user = resource(
  (id, { signal } = {}) => fetch(`/api/users/${id}`, { signal }).then(r => r.json()),
  { cache, key: (id = "") => `user:${id}` }
);

const team = resource(
  (teamId, { signal } = {}) => fetch(`/api/teams/${teamId}`, { signal }).then(r => r.json()),
  { cache, key: (teamId = "") => `team:${teamId}` }
);

// Now: user/team both participate in the same cache.
```

## Explanation

* If you don’t pass `opts.cache`, `resource()` constructs its own cache internally.
* Passing a shared cache makes your app consistent:

  * background revalidation is centralized
  * resources can “see” each other’s updates via shared keys
  * memory caps (`maxSize`) apply once, not per-resource

## Gotchas / best practices

> Tip
> If you care about SSR/hydration or want truly global caching, **always** create one app-level cache and pass it into every resource.

---

# **6. Recipe 4 — True SWR: Serve Fast, Refresh in Background**

## Scenario

You want:

* Fast UI (serve last good value immediately)
* Freshness constraints (TTL)
* Optional stale window (SWR) before considering the value “too old”

## Code

```js
import { resource } from "./resource.js";
import createCache from "./create-cache.js";
import { effect } from "./effect-shim.js";

const cache = createCache({ maxSize: 1000 });

const posts = resource(
  async (_, { signal } = {}) => {
    const r = await fetch("/api/posts", { signal });
    if (!r.ok) throw new Error("Failed to load posts");
    return r.json();
  },
  {
    cache,
    key: "posts:index",
    ttl: 10_000,     // after 10s, data becomes stale
    swr: 60_000,     // allow up to 60s of "stale while revalidate"
  }
);

// First load
posts.refresh().catch(console.error);

// UI: show a subtle stale indicator
effect(() => {
  const badge = document.querySelector("#stale");
  if (!badge) return;
  badge.style.display = posts.isStale() ? "inline" : "none";
});
```

## What the module guarantees

* `data()` holds the **last known good value** (it’s not cleared just because refresh starts).
* `isStale()` is computed from `updatedAt()` + `ttl`/`swr` and **does not require DOM timers**.

## What’s delegated elsewhere

* Background revalidation scheduling for stale cache entries is delegated to the cache + underlying reactive map (not implemented in `resource.js` itself).

## Gotchas / best practices

> Warning
> SWR only “makes sense” when `ttl > 0`. In this module, `swr` is effectively **0 unless you explicitly enable it** (e.g. `swr: true` or `swr: 60000`) *and* `ttl` is non-zero.

---

# **7. Recipe 5 — Prefetch Without UI Jank**

## Scenario

You want to refresh the cache in the background without:

* flipping your UI into `"loading"` / `"refreshing"`
* interrupting the user

This module’s `prefetch()` is a “warm cache” action for the **currently bound key**.

## Code: “Silent refresh” pattern

```js
import { resource } from "./resource.js";

const feed = resource(
  async (_, { signal } = {}) => {
    const r = await fetch("/api/feed", { signal });
    return r.json();
  },
  { key: "feed", ttl: 15_000, swr: 60_000 }
);

// Normal initial fetch (shows loading/refreshing as needed)
feed.refresh();

// Later: warm cache quietly (does not set status to loading/refreshing)
setInterval(() => {
  feed.prefetch({ reason: "interval-warm" });
}, 10_000);
```

## Explanation

* `prefetch()` calls `cache.prefetch(key, fetcher, { ttl, reason })`.
* The module intentionally **does not set** `status` to `"loading"` or `"refreshing"` inside `prefetch()`.

## Gotchas / best practices

> Note
> Because the resource is subscribed to the cache key, a successful prefetch may still result in new `data()` being mirrored into your resource (which is usually what you want). The “quiet” part is about not flipping the resource into an explicit loading state.

> Tip
> For prefetching *other keys* (e.g. hover a link to `/post/42`), prefer using the **shared cache directly** (`cache.prefetch("post:42", ...)`) or create an ephemeral resource instance that shares the same cache.

---

# **8. Recipe 6 — Optimistic Updates With `mutate()` (Rollback + Remote Commit)**

## Scenario

You want “instant UI”:

* update the UI immediately (optimistic)
* attempt a server write
* rollback on failure (default behavior inside the cache’s mutation logic)

`resource.mutate()` delegates to the underlying cache’s `mutate(key, updaterOrValue, meta)`.

## Code: optimistic “like” button

```js
import { resource } from "./resource.js";
import createCache from "./create-cache.js";

const cache = createCache({ offline: { queue: true } });

const post = resource(
  (id, { signal } = {}) => fetch(`/api/posts/${id}`, { signal }).then(r => r.json()),
  { cache, key: (id = "") => `post:${id}` }
);

await post.load(42);

// Optimistic update with remote commit
async function like() {
  await post.mutate(
    (prev) => ({ ...prev, liked: true, likes: (prev.likes || 0) + 1 }),
    {
      // Optional: perform remote write and decide conflict policy
      remote: async (optimisticValue, prevValue) => {
        const r = await fetch(`/api/posts/42/like`, { method: "POST" });
        if (!r.ok) throw new Error("Like failed");
        return r.json(); // server's canonical post object
      },

      // Optional conflict resolution:
      // - 'server-wins' (default)
      // - 'client-wins'
      // - 'merge' with merge(prev, optimistic, server)
      conflict: "server-wins",

      // Default rollback behavior is enabled unless you set rollbackOnError: false
      rollbackOnError: true,
    }
  );
}
```

## Explanation

* Your updater runs immediately against the cached value.
* The cache optionally calls your `remote()` function:

  * On success: cache writes server value (depending on conflict policy)
  * On failure: cache rolls back (unless disabled), and returns `{ ok:false, error }` internally

## Gotchas / best practices

> Tip
> If you want truly consistent optimistic behavior across your whole app, use a shared cache and do all optimistic writes through `resource.mutate()` or `cache.mutate()`—not ad-hoc local state.

---

# **9. Recipe 7 — Cancel & Supersede Inflight Requests (Search / Typeahead)**

## Scenario

User is typing quickly; you want:

* old request canceled
* newest request wins
* no UI lockups

This module cancels “resource-local” inflight requests when a new refresh begins, by aborting the previous `AbortController`.

## Code

```js
import { resource } from "./resource.js";
import { signal, effect } from "./effect-shim.js";

const q = signal("");

const search = resource(
  async (query, { signal } = {}) => {
    const r = await fetch(`/api/search?q=${encodeURIComponent(query || "")}`, { signal });
    if (!r.ok) throw new Error("Search failed");
    return r.json();
  },
  {
    key: (query = "") => `search:${query}`,
    dedupeWindow: 150, // coalesce identical inflight requests for a short window
  }
);

// React to query changes
effect(() => {
  const query = q().trim();

  // Cancel immediately if empty
  if (!query) {
    search.cancel("empty-query");
    return;
  }

  // Load new query; supersedes prior refresh (previous inflight aborts)
  search.load(query).catch(() => {});
});
```

## Explanation

* Calling `refresh()`/`load()`:

  * aborts any previous `_ac` (best-effort)
  * creates a new controller and passes its `signal` to your fetcher
* `dedupeWindow` also coalesces identical requests across resources with the same key (module-level `SINGLEFLIGHT`)

## Gotchas / best practices

> Warning
> Cancellation only works if your fetcher respects the AbortSignal (e.g. passes `signal` into `fetch()`).

---

# **10. Recipe 8 — Suspense-Style Reads With `get()`**

## Scenario

You want Suspense-like behavior:

* if data isn’t ready, throw a Promise
* if there’s an error, throw the error
* otherwise return the value

This is exactly what `get()` does when `opts.suspense === true`.

## Code: manual Suspense boundary (framework-agnostic)

```js
import { resource } from "./resource.js";

const profile = resource(
  (id, { signal } = {}) => fetch(`/api/users/${id}`, { signal }).then(r => r.json()),
  { suspense: true, key: (id = "") => `user:${id}` }
);

// Minimal async boundary helper
async function renderWithSuspense(renderFn) {
  while (true) {
    try {
      renderFn();
      return;
    } catch (thrown) {
      // Promise thrown => await and retry
      if (thrown && typeof thrown.then === "function") {
        await thrown;
        continue;
      }
      // Non-promise => error
      throw thrown;
    }
  }
}

profile.load(42);

renderWithSuspense(() => {
  const user = profile.get(); // may throw Promise or Error
  document.querySelector("#out").textContent = `Hello, ${user.name}`;
}).catch((e) => {
  document.querySelector("#out").textContent = `Error: ${String(e?.message || e)}`;
});
```

## Gotchas / best practices

* `get()` throws a Promise only when:

  * `opts.suspense === true` AND
  * `status()` is `"loading"` OR `data()` is `undefined`
* `get()` throws the stored error when `status() === "error"` and `error()` is truthy.

> Tip
> Even if you don’t use Suspense, you can still use `get()` as a “strict read”: it will throw errors instead of silently returning `undefined`.

---

# **11. Recipe 9 — Instrumentation With Resource Events + Global Plugins**

## Scenario

You want observability:

* log every refresh, success, error, mutate, cancel, dispose
* or integrate with a custom tracer/devtools panel

You have two layers:

1. **Per-resource**: `res.on(name, handler)`
2. **Global**: `useResourcePlugin(pluginObject)`

## Code: per-resource event hooks

```js
import { resource } from "./resource.js";

const r = resource(async () => fetch("/api/feed").then(r => r.json()), { key: "feed" });

const off = r.on("success", ({ key, value }) => {
  console.log("[resource success]", key, value);
});

r.refresh();

// Later
// off();
```

## Code: global plugin (applies to all resources)

```js
import { useResourcePlugin } from "./resource.js";

const uninstall = useResourcePlugin({
  onResourceCreate({ key }) {
    console.log("[resource:create]", key);
  },
  onRequestStart({ key, reason }) {
    console.log("[resource:request:start]", key, reason);
  },
  onRequestEnd({ key }) {
    console.log("[resource:request:end]", key);
  },
  onResourceEvent({ name, payload, key }) {
    console.log("[resource:event]", name, key, payload);
  },
  onDispose({ key }) {
    console.log("[resource:dispose]", key);
  },
});

// Later
// uninstall();
```

## Gotchas / best practices

* Both `.on(...)` and `useResourcePlugin(...)` are best-effort: they swallow handler errors.
* Resource event names you can rely on (✅ confirmed emissions):

  * `"refresh"`, `"success"`, `"error"`, `"mutate"`, `"cancel"`, `"dispose"`, `"revalidate"`, `"stale"`

---

# **12. Recipe 10 — SSR/Hydration Seeding (The Realistic Approach)**

## Scenario

You SSR-render markup and want the browser to start with data already present.

This module supports two practical mechanisms:

1. **Per-resource `initialData`** to seed visible state
2. **Cache hydration** via `rehydrate(cache, snap)` (or directly `cache.hydrate(snap)`)

> Warning
> The exported `dehydrate(res)` helper in this file is explicitly described in comments as “best-effort” and does **not** have access to the resource’s internal cache. For real SSR dehydration, use your app-level shared cache and call `cache.serialize()` directly.

## Code: server embeds cache snapshot + client hydrates

### Server (pseudo)

```js
// You must use a shared cache in your app so you can serialize it.
const cache = createCache({ persist: false });

// Create resources using this cache, load them, render HTML…
const user = resource(fetchUser, { cache, key: "user:42" });
await user.refresh();

// Embed snapshot into the HTML:
const snap = cache.serialize();
const html = `
  <script>window.__RNR_CACHE__ = ${JSON.stringify(snap)};</script>
`;
```

### Client

```js
import createCache from "./create-cache.js";
import { rehydrate, resource } from "./resource.js";

const cache = createCache();

rehydrate(cache, window.__RNR_CACHE__, { revalidateOnHydrate: true });

const user = resource(
  (id, { signal } = {}) => fetch(`/api/users/${id}`, { signal }).then(r => r.json()),
  {
    cache,
    key: (id = "") => `user:${id}`,
    // Optional: also seed the resource's own visible value:
    // initialData: window.__USER__ (if you embed it)
  }
);

// Now user.data() can be immediately available if present in cache snapshot.
```

## Gotchas / best practices

* Treat the cache as the SSR boundary: resources don’t expose their cache instance, so your app must own it.
* If you set `revalidateOnHydrate: true`, hydration triggers an invalidate-all in a microtask, nudging background refetch.

---

# **13. Summary**

In production, the “sweet spot” for `resource()` is:

* Use a **shared cache** for your whole app
* Use stable `key` strategies for dedupe and correctness
* Use `ttl` + `swr` for fast UIs with controllable freshness
* Use `mutate()` for optimistic updates (especially with offline queue enabled in the cache)
* Use `cancel()` + abort-aware fetchers for typeahead and route churn
* Use `.on()` + `useResourcePlugin()` for observability and debugging

---

Reply: **“Begin Chapter 8”** to continue.

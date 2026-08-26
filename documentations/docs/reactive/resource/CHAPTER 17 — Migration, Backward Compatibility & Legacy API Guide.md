# **RawNode Reactive — `resources/assets/js/reactive/libs/resource.js` Documentation**

## **CHAPTER 17 — Migration, Backward Compatibility & Legacy API Guide**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **17.1 Purpose of This Chapter**

`resource.js` contains both a **modern Resource API** and a small set of **legacy/backward-compatible aliases**.

This chapter explains how to migrate safely from older usage patterns to the current production-grade shape.

You’ll learn:

* Which legacy APIs still exist
* What each alias maps to
* Which APIs are safe to keep
* Which patterns should be modernized
* How to migrate old resources without changing app behavior
* How to avoid subtle migration bugs around keys, cache sharing, SSR, and loading state

---

# **17.2 Public Backward-Compatible API Surface**

At the bottom of `resource()`, the returned API includes this compatibility section:

```js
{
  // Back-compat (legacy)
  loading,
  load,
  invalidate,
  revalidate,
}
```

These are not separate systems. They are adapters over the modern API.

---

## **17.2.1 Legacy API Table**

| Legacy API           | Current Equivalent                               | Status                  | Notes                                                                |
| -------------------- | ------------------------------------------------ | ----------------------- | -------------------------------------------------------------------- |
| `loading`            | `isLoading`                                      | ✅ Safe alias            | Exact alias: `const loading = isLoading`.                            |
| `load(...args)`      | `refresh({ reason: "load" })` + param/key update | ✅ Still important       | The only method that updates `_params` and recomputes key from args. |
| `invalidate(match?)` | `cache.invalidate(...)`                          | ✅ Safe but cache-scoped | Delegates to the resource’s backing cache.                           |
| `revalidate()`       | `refresh({ reason: "revalidate" })`              | ✅ Safe alias            | Same fetch behavior as `refresh()`, with a fixed reason.             |

> Note
> “Legacy” does **not** mean “broken.” In this module, `load()` is still a genuinely useful API because it updates request params and key identity together.

---

# **17.3 `loading` → `isLoading`**

## **17.3.1 What changed**

Older code may read:

```js
if (res.loading()) {
  showSpinner();
}
```

Modern code usually reads:

```js
if (res.isLoading()) {
  showSpinner();
}
```

Internally, both are the same computed getter.

```js
const loading = isLoading;
```

So this is a naming migration, not a behavior migration.

---

## **17.3.2 Migration recommendation**

### ✅ Keep if you need backward compatibility

```js
const busy = res.loading();
```

### ✅ Prefer in new code

```js
const busy = res.isLoading();
```

## **17.3.3 Why `isLoading` is clearer**

`loading` sounds like a mutable state field.

`isLoading()` communicates:

* it is a boolean
* it is derived
* it includes both `"loading"` and `"refreshing"`

Actual condition:

```js
status() === "loading" || status() === "refreshing"
```

---

# **17.4 `load(...args)` — Still a First-Class Pattern**

## **17.4.1 What `load()` does**

`load(...args)` is more than a convenience wrapper.

It performs the parameterized resource flow:

1. Stores params:

   * one arg → that arg
   * multiple args → array of args
2. Recomputes the key using `keyFn(...args)`
3. Rebinds to the new cache key if needed
4. Cancels the previous cache handle if supported
5. Calls:

```js
refresh({ reason: "load" })
```

---

## **17.4.2 Old pattern**

```js
const user = resource(fetchUser);

await user.load(42);
```

This still works.

If no explicit `key` is provided, the resource uses stable stringification of load args.

---

## **17.4.3 Preferred modern pattern**

For production apps, keep `load()` but add an explicit key function:

```js
import { resource } from "./resource.js";

const user = resource(
  async (id, { signal }) => {
    const r = await fetch(`/api/users/${id}`, { signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  },
  {
    key: (id = "unset") => `user:${id}`,
    ttl: 30_000,
    swr: true,
  }
);

await user.load(42);
```

This gives you:

* clear cache keys
* predictable dedupe
* easier debugging
* safer persistence

---

## **17.4.4 Migration gotcha: `key()` is called before `load()`**

The module computes an initial key immediately:

```js
let _keyStr = keyFn();
```

So if your key function expects required args, this can break:

```js
// ❌ Risky: id is undefined during initial resource creation
const user = resource(fetchUser, {
  key: (id) => `user:${id.toString()}`
});
```

Use defaults:

```js
// ✅ Safe
const user = resource(fetchUser, {
  key: (id = "unset") => `user:${id}`
});
```

---

# **17.5 `revalidate()` → `refresh({ reason: "revalidate" })`**

## **17.5.1 What changed**

Older code may call:

```js
await res.revalidate();
```

This still works.

Internally it is:

```js
const revalidate = () => refresh({ reason: "revalidate" });
```

So it has the same request behavior as `refresh()`.

---

## **17.5.2 When to keep `revalidate()`**

Keep `revalidate()` when your code is semantically saying:

> “The current value may be stale; check it again.”

Example:

```js
window.addEventListener("focus", () => {
  profile.revalidate().catch(() => {});
});
```

---

## **17.5.3 When to prefer `refresh()`**

Use `refresh()` when you want to pass:

* a custom reason
* a custom retry policy

```js
await profile.refresh({
  reason: "settings-saved",
  retry: {
    attempts: 3,
    backoff: "jitter",
    baseDelayMs: 200,
    maxDelayMs: 1500,
  },
});
```

---

# **17.6 `invalidate(match?)` — Cache-Level Invalidations**

## **17.6.1 What it does**

`invalidate(match)` delegates to the backing cache:

```js
function invalidate(match) {
  if (match == null) return cache.invalidate(() => true);
  if (typeof match === "function") return cache.invalidate(match);
  return cache.invalidate(match);
}
```

So:

* `invalidate()` invalidates all entries in that resource’s cache
* `invalidate(predicate)` delegates predicate matching
* `invalidate(keyOrPattern)` delegates cache behavior for that argument

---

## **17.6.2 Important migration rule**

`invalidate()` is scoped to the **cache instance backing that resource**.

If every resource created its own cache, then:

```js
users.invalidate();
```

does **not** necessarily invalidate `posts`, `profile`, or `settings`.

For app-wide invalidation, use a shared cache:

```js
import { createCache } from "./create-cache.js";
import { resource } from "./resource.js";

const cache = createCache();

const users = resource(fetchUsers, { cache, key: "users" });
const profile = resource(fetchProfile, { cache, key: "profile" });

// App-wide invalidation:
cache.invalidate(() => true);
```

---

## **17.6.3 Recommended migration**

### Old

```js
user.invalidate();
```

### Better

```js
appCache.invalidate((key) => String(key).startsWith("user:"));
```

### Still acceptable

```js
user.invalidate((key) => String(key).startsWith("user:"));
```

As long as `user` is backed by the same shared cache used by the rest of the app.

---

# **17.7 Migrating from “Manual Loading State”**

Older application code often looks like this:

```js
let loading = false;
let error = null;
let data = null;

async function loadUser(id) {
  loading = true;
  error = null;

  try {
    const r = await fetch(`/api/users/${id}`);
    data = await r.json();
  } catch (e) {
    error = e;
  } finally {
    loading = false;
  }
}
```

With `resource()`, this becomes:

```js
import { resource } from "./resource.js";

const user = resource(
  async (id, { signal }) => {
    const r = await fetch(`/api/users/${id}`, { signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  },
  {
    key: (id = "unset") => `user:${id}`,
  }
);

await user.load(42);
```

And state becomes:

```js
user.data();
user.error();
user.status();
user.isLoading();
```

---

## **17.7.1 Why this migration is safer**

Manual state often has race bugs:

* old request resolves after new request
* loading flag flips false too early
* error remains after success
* stale data gets cleared unnecessarily

`resource()` handles:

* abort/supersede
* dedupe
* status transitions
* cache write-through
* last-good value behavior
* scheduled event fan-out

---

# **17.8 Migrating from Direct `fetch()` to Resource Fetcher**

## **17.8.1 Old fetch function**

```js
async function fetchUser(id) {
  const r = await fetch(`/api/users/${id}`);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
```

## **17.8.2 Resource-compatible fetcher**

```js
async function fetchUser(id, { signal, ctx } = {}) {
  const r = await fetch(`/api/users/${id}`, {
    signal,
    headers: {
      "X-App-Version": ctx?.version || "dev",
    },
  });

  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
```

## **17.8.3 Create the resource**

```js
const user = resource(fetchUser, {
  key: (id = "unset") => `user:${id}`,
  fetcherContext: {
    version: "1.0.0",
  },
});
```

> Tip
> Always accept the second fetcher argument. Even if you do not need `ctx`, passing `signal` into `fetch()` gives you cancellation support.

---

# **17.9 Migrating to a Shared Cache**

## **17.9.1 Before: isolated caches**

```js
const users = resource(fetchUsers, { key: "users" });
const profile = resource(fetchProfile, { key: "profile" });
const settings = resource(fetchSettings, { key: "settings" });
```

This works, but each resource creates its own cache unless `opts.cache` is passed.

## **17.9.2 After: app-level cache**

```js
import { createCache } from "./create-cache.js";
import { resource } from "./resource.js";

export const appCache = createCache({
  ttl: 30_000,
  swr: 30_000,
  maxSize: 2000,
  persist: false,
});

export const users = resource(fetchUsers, {
  cache: appCache,
  key: "users",
});

export const profile = resource(fetchProfile, {
  cache: appCache,
  key: "profile",
});

export const settings = resource(fetchSettings, {
  cache: appCache,
  key: "settings",
});
```

---

## **17.9.3 Benefits**

A shared cache gives you:

* one SSR snapshot
* one persistence namespace
* one invalidation surface
* better dedupe
* centralized stats
* predictable memory limits

> Warning
> Resource-level singleflight dedupes by key across instances, even if their caches differ. For shared data, always share the cache too, or you can dedupe the request without sharing the resulting cache entry consistently across instances.

---

# **17.10 Migrating SSR Usage**

## **17.10.1 Legacy-style assumption**

You may expect this to serialize live resource data:

```js
const snap = dehydrate(userResource);
```

But the current implementation cannot access the resource’s internal cache. It creates a new cache and serializes that.

So this is not the correct production SSR extraction path.

---

## **17.10.2 Correct production SSR pattern**

Own the cache:

```js
import { createCache } from "./create-cache.js";
import { resource } from "./resource.js";

const cache = createCache({
  ttl: 30_000,
  swr: 30_000,
});

const user = resource(fetchUser, {
  cache,
  key: (id = "unset") => `user:${id}`,
});

await user.load(42);

const snap = cache.serialize();
```

Client:

```js
import { createCache } from "./create-cache.js";
import { rehydrate, resource } from "./resource.js";

const cache = createCache({
  ttl: 30_000,
  swr: 30_000,
});

rehydrate(cache, window.__RNR_CACHE__, {
  revalidateOnHydrate: true,
});

const user = resource(fetchUser, {
  cache,
  key: (id = "unset") => `user:${id}`,
});
```

---

# **17.11 Migrating Error Handling**

## **17.11.1 Old pattern**

```js
try {
  await loadUser();
} catch (e) {
  showError(e);
}
```

## **17.11.2 Resource pattern**

You have two layers:

### Promise-level handling

```js
try {
  await user.refresh();
} catch (e) {
  showError(e);
}
```

### Reactive handling

```js
import { effect } from "./effect-shim.js";

effect(() => {
  if (user.status() === "error") {
    showError(user.error());
  }
});
```

### Event-level handling

```js
user.on("error", ({ error }) => {
  reportError(error);
});
```

---

## **17.11.3 Best practice**

Use:

* Promise errors for immediate flow control
* signals for UI rendering
* events/plugins for logging and monitoring

Do not rely only on one layer for everything.

---

# **17.12 Migrating to Optimistic Updates**

## **17.12.1 Old local-state mutation**

```js
post.liked = true;
post.likes++;
await fetch(`/api/posts/${post.id}/like`, { method: "POST" });
```

This updates only one local object and can desync other UI.

---

## **17.12.2 Resource mutation**

```js
await postResource.mutate(
  (prev) => ({
    ...prev,
    liked: true,
    likes: (prev?.likes || 0) + 1,
  }),
  {
    remote: async (optimistic, prev) => {
      const r = await fetch(`/api/posts/${optimistic.id}/like`, {
        method: "POST",
      });

      if (!r.ok) throw new Error("Like failed");

      return r.json();
    },
    rollbackOnError: true,
    conflict: "server-wins",
  }
);
```

Because `mutate()` delegates to the cache, any resource observing the same shared cache key can see the optimistic update.

---

# **17.13 Migration Checklist**

Use this checklist when upgrading older code to modern `resource.js` usage.

## **17.13.1 Identity**

* ✅ Add explicit `key` to every resource.
* ✅ Include params in the key.
* ✅ Avoid keys containing secrets.
* ✅ Avoid constant keys for parameterized data.

## **17.13.2 Cache**

* ✅ Create one shared cache for app-wide data.
* ✅ Pass `cache` into resources.
* ✅ Use `cache.serialize()` for SSR.
* ✅ Use `rehydrate(cache, snap)` on the client.

## **17.13.3 Fetcher**

* ✅ Accept `(params, { signal, ctx })`.
* ✅ Pass `signal` into `fetch`.
* ✅ Throw on real failures.
* ✅ Treat abort behavior intentionally.

## **17.13.4 UI**

* ✅ Use `isLoading()` instead of `loading()` in new code.
* ✅ Render `"refreshing"` as “keep data but show small activity indicator.”
* ✅ Treat `data() !== undefined` as possible hydrated/seeded readiness.
* ✅ Do not expect `status() === "stale"`.

## **17.13.5 Lifecycle**

* ✅ Call `dispose()` for view-scoped resources.
* ✅ Avoid per-resource focus/reconnect hooks unless lifecycle is controlled.
* ✅ Uninstall plugins in tests/devtools teardown.

---

# **17.14 Anti-Patterns to Remove During Migration**

## **Anti-pattern 1 — Constant key for dynamic data**

```js
// ❌ Wrong: user 1 and user 2 share the same key
const user = resource(fetchUser, { key: "user" });
```

Use:

```js
// ✅ Correct
const user = resource(fetchUser, {
  key: (id = "unset") => `user:${id}`,
});
```

---

## **Anti-pattern 2 — Creating resources inside render loops**

```js
function renderUser(id) {
  const user = resource(fetchUser, { key: (id) => `user:${id}` });
  user.load(id);
}
```

Use a stable resource instance:

```js
const user = resource(fetchUser, {
  key: (id = "unset") => `user:${id}`,
});

function renderUser(id) {
  user.load(id);
}
```

---

## **Anti-pattern 3 — Isolated caches for shared app data**

```js
const a = resource(fetcher, { key: "shared" });
const b = resource(fetcher, { key: "shared" });
```

Use:

```js
const cache = createCache();

const a = resource(fetcher, { cache, key: "shared" });
const b = resource(fetcher, { cache, key: "shared" });
```

---

## **Anti-pattern 4 — Assuming `initialData` writes to cache**

```js
const res = resource(fetcher, {
  key: "profile",
  initialData: profileFromServer,
});

console.log(res.peek()); // may be undefined
```

Use cache hydration for cache-backed SSR:

```js
rehydrate(cache, snapshot);
```

---

# **17.15 Summary**

The current `resource.js` API remains backward-compatible while encouraging more explicit, production-friendly usage.

Keep these migration rules:

* `loading` still works, but use `isLoading()` in new code.
* `load(...args)` is still valuable and should remain your parameterized fetch entry point.
* `revalidate()` is just `refresh({ reason: "revalidate" })`.
* `invalidate()` delegates to the backing cache, so app-wide invalidation needs a shared cache.
* The most important migration is not syntax—it is architecture:

  * stable explicit keys
  * shared cache
  * abort-aware fetchers
  * SSR through `cache.serialize()` / `rehydrate()`
  * explicit cleanup

Done well, migration does not just preserve behavior; it makes your data layer more predictable, observable, and production-safe.

---

Reply: **“Begin Chapter 18”** to continue.

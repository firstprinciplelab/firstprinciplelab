# **RawNode Reactive — `resources/assets/js/reactive/libs/resource.js` Documentation**

## **CHAPTER 20 — Final Quick Reference, API Cheat Sheet & Quality Gate**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **20.1 Purpose of This Chapter**

This chapter is the final compact reference for `resource.js`.

Use it when you need to quickly answer:

* “What does this module export?”
* “What does a resource instance return?”
* “Which options are real runtime options?”
* “Which events can I listen to?”
* “Which plugin hooks exist?”
* “What is the safest production setup?”
* “What should I check before shipping?”

This chapter intentionally compresses the entire documentation into a practical **developer reference card**.

---

# **20.2 Module Export Cheat Sheet**

`resource.js` exports four public APIs:

```js
import {
  resource,
  useResourcePlugin,
  dehydrate,
  rehydrate,
} from "./resource.js";
```

| Export              | Type     | Purpose                                | Production Notes                         |
| ------------------- | -------- | -------------------------------------- | ---------------------------------------- |
| `resource`          | function | Creates a reactive async data resource | Main API                                 |
| `useResourcePlugin` | function | Installs a global resource plugin      | Best for instrumentation/devtools        |
| `dehydrate`         | function | Best-effort SSR snapshot helper        | Limited; prefer `cache.serialize()`      |
| `rehydrate`         | function | Hydrates a cache snapshot              | Production-usable when you own the cache |

---

# **20.3 Canonical Production Import Pattern**

For real applications, import both the resource module and the cache module:

```js
import { resource, rehydrate, useResourcePlugin } from "./resource.js";
import { createCache } from "./create-cache.js";
import { effect } from "./effect-shim.js";
```

Recommended production shape:

```js
const appCache = createCache({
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

Then pass `appCache` into each resource:

```js
const user = resource(fetchUser, {
  cache: appCache,
  key: (id = "unset") => `user:${id}`,
  ttl: 30_000,
  swr: true,
});
```

> Tip
> A shared cache is the single most important production integration pattern. It improves dedupe, SSR, mutation consistency, persistence control, and invalidation.

---

# **20.4 Fetcher Cheat Sheet**

A resource fetcher receives:

```js
(params, { signal, ctx }) => any | Promise<any>
```

## **Minimal fetcher**

```js
async function fetchUser(id, { signal }) {
  const r = await fetch(`/api/users/${encodeURIComponent(id)}`, {
    signal,
    credentials: "same-origin",
  });

  if (!r.ok) {
    throw new Error(`HTTP ${r.status}`);
  }

  return r.json();
}
```

## **Fetcher with context**

```js
const user = resource(
  async (id, { signal, ctx }) => {
    const r = await fetch(`/api/users/${id}`, {
      signal,
      headers: {
        ...(ctx?.headers || {}),
      },
    });

    if (!r.ok) throw new Error(`HTTP ${r.status}`);

    return r.json();
  },
  {
    key: (id = "unset") => `user:${id}`,
    fetcherContext: {
      headers: {
        "X-Requested-With": "RawNodeReactive",
      },
    },
  }
);
```

## **Fetcher rules**

* Accept the second argument.
* Pass `signal` into `fetch()`.
* Throw for real failures.
* Normalize abort behavior if your UI treats cancellation differently from errors.
* Return the final cached value.

---

# **20.5 Resource Instance Cheat Sheet**

`resource(fetcher, opts)` returns this object:

```js
{
  // Signals
  data,
  error,
  status,
  isLoading,
  isStale,
  updatedAt,
  fetching,

  // Accessors
  peek,
  get,

  // Controls
  refresh,
  prefetch,
  mutate,
  cancel,

  // Subscriptions / selectors
  subscribe,
  select,
  on,

  // Lifecycle
  dispose,

  // Back-compat
  loading,
  load,
  invalidate,
  revalidate,
}
```

---

# **20.6 Signal Reference**

| Property      | Type            | Meaning                                             |
| ------------- | --------------- | --------------------------------------------------- |
| `data()`      | getter signal   | Last known good value                               |
| `error()`     | getter signal   | Last stored error, or `null`                        |
| `status()`    | getter signal   | Current lifecycle status                            |
| `isLoading()` | computed getter | `true` when status is `"loading"` or `"refreshing"` |
| `fetching()`  | computed getter | Alias of `isLoading()`                              |
| `isStale()`   | computed getter | TTL/SWR stale indicator                             |
| `updatedAt()` | getter signal   | Local timestamp of last accepted update             |

## **Status values you should handle**

```js
"idle"
"loading"
"refreshing"
"ready"
"error"
```

The typedef includes `"stale"`, but current runtime behavior exposes staleness through:

```js
res.isStale()
```

and the `"stale"` event.

Do not write UI that depends on:

```js
res.status() === "stale"
```

---

# **20.7 Control Method Reference**

## **`refresh(userOpts?)`**

Fetch now.

```js
await res.refresh({
  reason: "manual",
  retry: {
    attempts: 3,
    backoff: "jitter",
    baseDelayMs: 200,
    maxDelayMs: 1500,
  },
});
```

Behavior:

* dedupes by key within dedupe window
* aborts superseded request
* sets `loading` / `refreshing`
* writes success into cache
* sets `error` on failure
* emits lifecycle events

---

## **`load(...args)`**

Set params, recompute key, rebind if needed, then refresh.

```js
await user.load(42);
```

Use this for parameterized resources.

```js
const user = resource(fetchUser, {
  key: (id = "unset") => `user:${id}`,
});
```

---

## **`prefetch(userOpts?)`**

Warm the current cache key without explicitly flipping visible status to loading.

```js
await res.prefetch({
  reason: "hover",
});
```

Best for:

* hover prefetch
* route anticipation
* background warming

---

## **`mutate(updaterOrValue, mopts?)`**

Optimistically update through the cache.

```js
await post.mutate((prev) => ({
  ...prev,
  liked: true,
  likes: (prev?.likes || 0) + 1,
}));
```

With remote commit:

```js
await post.mutate(
  (prev) => ({
    ...prev,
    liked: true,
    likes: (prev?.likes || 0) + 1,
  }),
  {
    remote: async (optimistic) => {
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

Advanced mutation behavior is delegated to the cache.

---

## **`cancel(reason?)`**

Abort the current in-flight request if possible.

```js
res.cancel("route-change");
```

Cancellation is best-effort. Your fetcher must use the provided `signal`.

---

## **`dispose()`**

Clean up a resource instance.

```js
res.dispose();
```

Use for view-scoped resources.

Do not usually dispose shared domain resources during normal navigation.

---

# **20.8 Accessor Reference**

## **`peek()`**

Read the cache value for the current key without LRU touch.

```js
const cached = res.peek();
```

Returns cached data or `undefined`.

---

## **`get()`**

Strict read accessor.

```js
const value = res.get();
```

Behavior:

* If `suspense: true` and data is missing/loading: throws a Promise.
* If status is `"error"` and `error()` exists: throws the error.
* Otherwise returns `data()`.

Manual Suspense-style boundary:

```js
try {
  const value = res.get();
  render(value);
} catch (thrown) {
  if (thrown && typeof thrown.then === "function") {
    thrown.then(() => render(res.get()));
  } else {
    renderError(thrown);
  }
}
```

---

# **20.9 Subscription & Selector Reference**

## **`subscribe(fn)`**

Subscribe to the state triad:

```js
const off = res.subscribe(({ data, error, status }) => {
  console.log(status, data, error);
});

off();
```

Use for state observation.

---

## **`select(selectorFn)`**

Create a computed derived getter from `data()`:

```js
const userName = user.select((u) => u?.name || "Anonymous");

console.log(userName());
```

Use for narrow reactive reads.

---

## **`on(name, handler)`**

Listen to resource lifecycle events:

```js
const off = res.on("success", ({ key, value }) => {
  console.log("success", key, value);
});

off();
```

Handlers are scheduled through the resource’s cooperative queue and do not throw outward.

---

# **20.10 Event Reference**

Confirmed event names:

| Event        | Payload           | Meaning                                     |
| ------------ | ----------------- | ------------------------------------------- |
| `refresh`    | `{ key, reason }` | A refresh started                           |
| `success`    | `{ key, value }`  | Refresh succeeded                           |
| `error`      | `{ key, error }`  | Refresh failed                              |
| `cancel`     | `{ key, reason }` | `cancel()` was called                       |
| `mutate`     | `{ key, meta }`   | Mutation completed/delegated                |
| `revalidate` | `{ key }`         | `prefetch()` completed successfully         |
| `stale`      | `{ key }`         | Cache reports stale while resource is ready |
| `dispose`    | `{ key }`         | `dispose()` was called                      |

## **Log all events**

```js
[
  "refresh",
  "success",
  "error",
  "cancel",
  "mutate",
  "revalidate",
  "stale",
  "dispose",
].forEach((name) => {
  res.on(name, (payload) => {
    console.log("[resource]", name, payload);
  });
});
```

> Warning
> Local `on("dispose")` listeners may not be reliable for disposal telemetry because `dispose()` clears local handlers. Prefer `useResourcePlugin({ onDispose })` for global disposal observation.

---

# **20.11 Plugin Reference**

Install a global plugin:

```js
import { useResourcePlugin } from "./resource.js";

const uninstall = useResourcePlugin({
  onResourceCreate({ key }) {},
  onRequestStart({ key, reason }) {},
  onRequestEnd({ key }) {},
  onResourceEvent({ name, payload, key }) {},
  onDispose({ key }) {},
});

uninstall();
```

## **Plugin hook table**

| Hook               | Payload                  | Purpose                     |
| ------------------ | ------------------------ | --------------------------- |
| `onResourceCreate` | `{ key }`                | Observe resource creation   |
| `onRequestStart`   | `{ key, reason }`        | Observe refresh start       |
| `onRequestEnd`     | `{ key }`                | Observe refresh completion  |
| `onResourceEvent`  | `{ name, payload, key }` | Observe all resource events |
| `onDispose`        | `{ key }`                | Observe disposal            |

## **Minimal metrics plugin**

```js
const stopMetrics = useResourcePlugin({
  onRequestStart({ key, reason }) {
    console.log("start", key, reason);
  },

  onRequestEnd({ key }) {
    console.log("end", key);
  },

  onResourceEvent({ name, key, payload }) {
    if (name === "error") {
      console.warn("resource error", key, payload.error);
    }
  },
});
```

Plugins are best-effort. Errors are swallowed by the module.

---

# **20.12 Options Cheat Sheet**

| Option                   | Runtime status                    | Recommended use                                |
| ------------------------ | --------------------------------- | ---------------------------------------------- |
| `key`                    | ✅ implemented                     | Always use explicit keys in production         |
| `cache`                  | ✅ implemented                     | Use shared app cache                           |
| `ttl`                    | ✅ implemented                     | Set for freshness/staleness                    |
| `swr`                    | ✅ implemented                     | Use `true` or ms value when TTL is enabled     |
| `dedupeWindow`           | ✅ implemented                     | Tune refresh burst behavior                    |
| `gcMaxSize`              | ✅ implemented for default cache   | Prefer shared cache `maxSize`                  |
| `revalidateOnFocus`      | ✅ implemented with cleanup caveat | Use carefully                                  |
| `revalidateOnReconnect`  | ✅ implemented with cleanup caveat | Use carefully                                  |
| `revalidateOnVisibility` | ⚠️ declared, unused               | Do not rely on it                              |
| `initialData`            | ✅ implemented                     | UI seed only; does not write cache             |
| `persist`                | ✅ partially implemented           | Prefer configuring persistence on shared cache |
| `retry`                  | ✅ implemented                     | Use for transient failures                     |
| `priority`               | ✅ implemented                     | Tune event/callback fan-out                    |
| `suspense`               | ✅ implemented                     | Use only with boundary                         |
| `transform`              | ⚠️ declared, unused               | Transform in fetcher/cache boundary            |
| `fetcherContext`         | ✅ implemented                     | Pass app/request context into fetcher          |
| `abortable`              | ⚠️ declared, unused               | Do not rely on it                              |
| `onSuccess`              | ✅ implemented                     | Success callback, scheduled                    |
| `onError`                | ✅ implemented                     | Error callback, scheduled                      |
| `onSettled`              | ✅ implemented                     | Settled callback, scheduled                    |
| `schedule`               | ✅ implemented                     | Controls cooperative event fan-out             |

---

# **20.13 Recommended Option Presets**

## **Default app resource**

```js
const res = resource(fetcher, {
  cache: appCache,
  key: "resource:key",
  ttl: 30_000,
  swr: true,
  retry: {
    attempts: 2,
    backoff: "jitter",
    baseDelayMs: 200,
    maxDelayMs: 1500,
  },
  priority: "normal",
  schedule: {
    mode: "raf",
    sliceMs: 8,
  },
});
```

## **Private user data**

```js
const privateRes = resource(fetcher, {
  cache: appCache,
  key: (id = "unset") => `private:user:${id}`,
  ttl: 15_000,
  swr: 30_000,
  persist: false,
  retry: {
    attempts: 1,
  },
});
```

## **Mostly static public data**

```js
const catalog = resource(fetchCatalog, {
  cache: appCache,
  key: "catalog:index",
  ttl: 5 * 60_000,
  swr: 10 * 60_000,
  retry: {
    attempts: 2,
    backoff: "jitter",
  },
});
```

## **Background/low-priority data**

```js
const metrics = resource(fetchMetrics, {
  cache: appCache,
  key: "metrics",
  ttl: 60_000,
  swr: true,
  priority: "low",
  schedule: {
    mode: "idle",
    sliceMs: 10,
  },
});
```

---

# **20.14 SSR / Hydration Cheat Sheet**

## **Correct server pattern**

```js
import { createCache } from "./create-cache.js";
import { resource } from "./resource.js";

const cache = createCache({
  ttl: 30_000,
  swr: 30_000,
  persist: false,
});

const user = resource(fetchUser, {
  cache,
  key: (id = "unset") => `user:${id}`,
});

await user.load(42);

const snapshot = cache.serialize();
```

## **Correct client pattern**

```js
import { createCache } from "./create-cache.js";
import { rehydrate, resource } from "./resource.js";

const cache = createCache({
  ttl: 30_000,
  swr: 30_000,
  persist: false,
});

const raw = document.querySelector("#__RNR_CACHE__")?.textContent;

if (raw) {
  rehydrate(cache, JSON.parse(raw), {
    revalidateOnHydrate: true,
  });
}

const user = resource(fetchUser, {
  cache,
  key: (id = "unset") => `user:${id}`,
});
```

## **Correct HTML snapshot embedding**

```html
<script type="application/json" id="__RNR_CACHE__">
{"v":1,"entries":[]}
</script>
```

## **Avoid**

```js
const snapshot = dehydrate(user);
```

`dehydrate(resource)` is best-effort and cannot access a resource’s internal cache. Use the app cache.

---

# **20.15 Debugging Cheat Sheet**

## **Print resource state**

```js
console.log({
  status: res.status(),
  data: res.data(),
  error: res.error(),
  isLoading: res.isLoading(),
  isStale: res.isStale(),
  updatedAt: res.updatedAt(),
  cached: res.peek(),
});
```

## **Subscribe to state**

```js
const off = res.subscribe(({ data, error, status }) => {
  console.log("[state]", status, { data, error });
});
```

## **Trace request lifecycle**

```js
res.on("refresh", ({ key, reason }) => {
  console.log("refresh", key, reason);
});

res.on("success", ({ key }) => {
  console.log("success", key);
});

res.on("error", ({ key, error }) => {
  console.warn("error", key, error);
});
```

## **Install global tracing**

```js
const off = useResourcePlugin({
  onRequestStart({ key, reason }) {
    console.log("[start]", key, reason);
  },

  onRequestEnd({ key }) {
    console.log("[end]", key);
  },

  onResourceEvent({ name, key }) {
    console.log("[event]", name, key);
  },
});
```

---

# **20.16 Common Mistakes and Fixes**

| Mistake                                   | Why it hurts                            | Fix                                 |
| ----------------------------------------- | --------------------------------------- | ----------------------------------- |
| No explicit key                           | Harder debugging, accidental collisions | Use `key: (...) => "domain:id"`     |
| Constant key for dynamic data             | Wrong data can overwrite cache          | Include params in the key           |
| Creating resources in render loops        | Extra caches/effects/listeners          | Create resources once               |
| Not sharing cache                         | Poor SSR/dedupe/invalidation            | Use app-level cache                 |
| Assuming `initialData` writes cache       | `peek()` remains undefined              | Use `rehydrate()` or `cache.set()`  |
| Expecting `status() === "stale"`          | Runtime does not set it                 | Use `isStale()`                     |
| Logging full payloads in plugins          | Privacy risk                            | Scrub logs                          |
| Forgetting plugin uninstall in tests      | Cross-test contamination                | Store and call uninstall            |
| Calling `get()` without Suspense boundary | Promise/Error thrown unexpectedly       | Use `data()` or catch thrown values |
| Ignoring abort signals                    | Late requests can still resolve         | Pass `signal` to fetch              |

---

# **20.17 Final Production Quality Gate**

Before marking a resource feature complete, verify the following.

## **Identity**

* ✅ Keys are explicit.
* ✅ Keys include all identity-defining params.
* ✅ Keys do not include secrets.
* ✅ Shared logical data uses shared keys intentionally.

## **Cache**

* ✅ App uses a shared cache.
* ✅ Cache has clear TTL/SWR policy.
* ✅ Persistence is disabled unless intentionally required.
* ✅ Logout/account switch clears private cached data.
* ✅ SSR uses `cache.serialize()` and `rehydrate(cache, snap)`.

## **Fetcher**

* ✅ Fetcher accepts `(params, { signal, ctx })`.
* ✅ Fetcher passes `signal` into network requests.
* ✅ Fetcher throws meaningful errors.
* ✅ Abort behavior is intentionally handled.
* ✅ Server/client URL handling is safe and encoded.

## **UI**

* ✅ UI handles `idle`.
* ✅ UI handles `loading`.
* ✅ UI handles `refreshing`.
* ✅ UI handles `ready`.
* ✅ UI handles `error`.
* ✅ UI uses `isStale()` for stale indicators.
* ✅ UI tolerates last-good data while refreshing.

## **Events & Plugins**

* ✅ Event handlers are lightweight.
* ✅ Plugins are trusted.
* ✅ Plugins do not log sensitive payloads.
* ✅ Plugins are uninstalled in tests/devtools teardown.

## **Lifecycle**

* ✅ View-scoped resources call `dispose()`.
* ✅ Shared resources are not disposed during normal navigation.
* ✅ Per-resource focus/reconnect hooks are used only with controlled lifecycle.

## **Testing**

* ✅ Tests cover success.
* ✅ Tests cover error.
* ✅ Tests cover retry when enabled.
* ✅ Tests cover dedupe for shared keys.
* ✅ Tests cover cancellation if relevant.
* ✅ Tests await microtasks for event fan-out.
* ✅ Tests uninstall global plugins.

---

# **20.18 Final Summary**

`resource.js` is RawNode Reactive’s async-data façade:

```txt
fetcher
  → resource refresh lifecycle
  → cache write-through
  → reactive signals
  → scheduled events/plugins
  → UI updates
```

Its strongest production pattern is:

```txt
shared app cache
+ explicit keys
+ abort-aware fetchers
+ resource signals
+ cache-based SSR hydration
+ careful lifecycle cleanup
```

When used this way, `resource()` gives RawNode Reactive applications a data layer that is:

* reactive,
* cache-aware,
* deduped,
* SWR-friendly,
* abortable,
* observable,
* testable,
* and safe to integrate into SSR/hydration flows.

This completes the production-grade documentation set for:

```txt
resources/assets/js/reactive/libs/resource.js
```

---

Reply: **“Begin Chapter 21”** to continue.

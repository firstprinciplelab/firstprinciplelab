# **RawNode Reactive Cache — `resources/assets/js/reactive/libs/cache.js` Documentation**

## **CHAPTER 17 — Production Adoption Checklist & Final Quality Gate**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This final production-focused chapter gives you a practical, deployment-ready checklist for adopting `cache.js` safely in a real RawNode Reactive application.

It consolidates the most important decisions from the previous chapters into one operational guide:

* How to initialize the default cache correctly
* How to choose TTL/SWR values
* How to avoid key collisions
* How to use persistence and cross-tab sync safely
* How to debug without slowing down hot paths
* How to validate SSR/hydration behavior
* How to avoid the known facade-level caveats

> Note
> This chapter does **not** introduce new APIs. It summarizes confirmed behavior from the module and turns it into a production checklist.

---

# **2. Recommended Production Bootstrap**

A production app should configure the cache **once, early**, before the first `get()`, `set()`, `prefetch()`, or `getDefaultCache()` call.

```js
import {
  configureDefaultCache,
  configureScheduler,
  useCachePlugin,
} from "./cache.js";

// 1) Configure default cache behavior before first use.
configureDefaultCache({
  ttl: 60_000,
  swr: true,
  dedupeInterval: 250,
  maxSize: 2000,
  maxBytes: 8 * 1024 * 1024,
  persist: false,
  broadcast: false,
  schedule: {
    mode: "microtask",
    sliceMs: 7,
  },
});

// 2) Configure facade-level bulk-operation scheduling.
configureScheduler({
  mode: "idle",
  sliceMs: 8,
  maxOpsPerTick: 500,
});

// 3) Optional lightweight production error sink.
useCachePlugin({
  onError(error, ctx) {
    console.warn("[cache]", ctx, error);
  },
});
```

## **2.1 Why initialize early?**

The default cache is created lazily. If you call configuration APIs **after** the default cache already exists, the module may rebuild it.

A rebuild is safe and best-effort, but it has costs:

* previous cache is serialized
* new cache instance is created
* snapshot is hydrated into the new cache
* observer layer is recreated
* cross-tab adapter subscription may be rewired
* plugins may be rebound

> Tip
> For predictable startup behavior, configure cache policy and scheduler during your app bootstrap phase.

---

# **3. Production Configuration Checklist**

Use this table before shipping.

| Area             | Recommended Production Decision                               | Why                                                |
| ---------------- | ------------------------------------------------------------- | -------------------------------------------------- |
| `ttl`            | Set a real TTL for API-backed data                            | Prevents stale data from living forever            |
| `swr`            | Use `true` or a short numeric window for user-facing reads    | Enables instant stale reads while refreshing       |
| `dedupeInterval` | Keep around `150–300ms`                                       | Coalesces duplicate route/widget fetches           |
| `maxSize`        | Set based on expected key count                               | Prevents unbounded memory growth                   |
| `maxBytes`       | Keep finite only if values are JSON-like and reasonably sized | Approximate soft budget; finite values are coerced |
| `persist`        | Keep `false` unless you explicitly need reload survival       | Avoids storing sensitive data at rest              |
| `broadcast`      | Keep `false` unless multi-tab coherence matters               | Cross-tab messaging expands operational complexity |
| scheduler mode   | Use `"idle"` for bulk-heavy apps                              | Reduces long tasks during invalidation/tagging     |
| plugins          | Keep hooks lightweight                                        | Plugins run synchronously in several paths         |
| keys             | Prefer explicit strings                                       | Better SSR, debugging, and persistence behavior    |

---

# **4. Key Strategy Checklist**

Keys are one of the most important production design decisions.

## **4.1 Prefer explicit string keys**

Recommended:

```js
set("user:42", user);
set("post:frontpage", posts);
set("settings:theme", "dark");
```

Avoid relying on large object keys in application-wide cache code:

```js
// Avoid in hot paths:
set({ type: "user", id: 42, filters: hugeObject }, user);
```

## **4.2 Use namespaces for feature isolation**

```js
import { withNamespace } from "./cache.js";

const users = withNamespace("users");
const posts = withNamespace("posts");
const settings = withNamespace("settings");

users.set("42", { id: 42, name: "Ava" });
posts.set("frontpage", [{ id: 1 }, { id: 2 }]);
settings.set("theme", "dark");
```

This produces predictable internal keys:

```txt
users::42
posts::frontpage
settings::theme
```

## **4.3 Avoid cyclic namespace keys**

`withNamespace()` normalizes non-primitive keys using a minimal stable serializer that does **not** support cycles.

Do not do this:

```js
const x = {};
x.self = x;

const users = withNamespace("users");

// Unsafe: cyclic key
users.get(x);
```

Use this instead:

```js
users.get("cyclic-object-id");
```

---

# **5. TTL / SWR Decision Guide**

## **5.1 Suggested TTL/SWR values**

| Data Type      |      Suggested TTL |        Suggested SWR | Notes                             |
| -------------- | -----------------: | -------------------: | --------------------------------- |
| Auth/session   |    `1_000–5_000ms` |          `0–2_000ms` | Invalidate aggressively on logout |
| User profile   | `30_000–120_000ms` |               `true` | Good SWR candidate                |
| Feed/frontpage |  `10_000–60_000ms` |               `true` | Depends on freshness needs        |
| Static config  |          `5–30min` |               `true` | Can persist if non-sensitive      |
| Search results |   `5_000–30_000ms` |         `0–10_000ms` | Key must include query params     |
| UI state       |       app-specific | usually `0` or short | Often better in memory only       |

## **5.2 `swr: true` rule**

When policy resolves `swr: true`:

```txt
swr = ttl / 2
```

So:

```js
configureDefaultCache({
  ttl: 60_000,
  swr: true,
});
```

Effectively means:

```txt
fresh for 60s
stale-but-servable for about 30s after that
```

---

# **6. Persistence Checklist**

Persistence should be an explicit product decision.

## **6.1 Do not persist sensitive values by default**

Avoid persisting:

* auth tokens
* session identifiers
* private user payloads
* payment data
* confidential documents
* raw server responses that may include hidden fields

Recommended:

```js
configureDefaultCache({
  persist: false,
});
```

## **6.2 If you persist, use explicit snapshot keys**

For SSR-style or SDSPA-style snapshot persistence, use a registered adapter and a versioned key.

```js
import {
  registerPersistenceAdapter,
  createIDBDriver,
  snapshot,
  hydrate,
} from "./cache.js";

const idb = createIDBDriver({
  dbName: "my-app-cache",
  storeName: "snapshots",
});

registerPersistenceAdapter({
  save: (key, snap) => idb.save(key, snap),
  load: (key) => idb.load(key),
});

const SNAPSHOT_KEY = "my-app:snapshot:v1";

await hydrate(null, { persistKey: SNAPSHOT_KEY });

// later
snapshot({ persistKey: SNAPSHOT_KEY });
```

## **6.3 Rotate persistence keys on shape changes**

If your cached payload shape changes, bump the key:

```txt
my-app:snapshot:v1
my-app:snapshot:v2
my-app:snapshot:v3
```

This avoids hydrating stale or incompatible data.

---

# **7. Cross-Tab Checklist**

Cross-tab behavior has multiple layers. Use it intentionally.

## **7.1 If you only need write propagation**

Enable default-cache broadcast:

```js
configureDefaultCache({
  broadcast: true,
});
```

This delegates cross-tab behavior to the underlying cache stack.

## **7.2 If you need invalidation messages**

Register a cross-tab adapter.

```js
import {
  registerCrossTabAdapter,
  invalidate,
} from "./cache.js";

const channel = new BroadcastChannel("my-app-cache");
const INSTANCE_ID = Math.random().toString(36).slice(2);

registerCrossTabAdapter({
  publish(msg) {
    channel.postMessage({
      ...msg,
      _from: INSTANCE_ID,
    });
  },
  subscribe(fn) {
    const handler = (event) => {
      const msg = event.data;
      if (!msg || msg._from === INSTANCE_ID) return;
      fn(msg);
    };

    channel.addEventListener("message", handler);

    return () => {
      channel.removeEventListener("message", handler);
    };
  },
});

invalidate("user:42");
```

## **7.3 Prefer serializable matchers**

Good cross-tab invalidation matchers:

```js
invalidate("user:42");
invalidateTag("users");

await invalidateMany({
  keys: ["user:1", "user:2"],
  tags: ["users"],
});
```

Avoid broadcasting predicates:

```js
// Avoid for cross-tab adapters:
invalidate((key) => String(key).startsWith("user:"));
```

Predicate functions are not portable across tabs.

---

# **8. SSR / Hydration Checklist**

## **8.1 Use string keys for SSR portability**

Primitive keys round-trip cleanly through snapshots.

Good:

```js
set("user:42", user);
set("route:/dashboard", payload);
```

Risky:

```js
set(["user", 42], user);
set({ type: "user", id: 42 }, user);
```

The underlying snapshot format preserves primitive keys directly. Non-primitive keys may hydrate back as hash-like string keys.

## **8.2 Server-side snapshot**

```js
import {
  set,
  snapshot,
} from "./cache.js";

set("route:/dashboard", {
  title: "Dashboard",
  stats: { users: 10 },
});

const snap = snapshot();

const html = `
  <script type="application/json" id="__RNR_CACHE__">
    ${JSON.stringify(snap).replace(/</g, "\\u003c")}
  </script>
`;
```

## **8.3 Client-side hydrate**

```js
import { hydrate } from "./cache.js";

const el = document.getElementById("__RNR_CACHE__");
const snap = el ? JSON.parse(el.textContent || "null") : null;

await hydrate(snap);
```

> Tip
> Hydrate before route rendering or resource subscriptions so the UI can read warm data immediately.

---

# **9. Plugin Checklist**

Plugins are useful, but they are privileged runtime code.

## **9.1 Keep plugin hooks fast**

Good:

```js
useCachePlugin({
  onWrite({ key }) {
    queueMicrotask(() => {
      console.debug("[cache write]", key);
    });
  },
});
```

Avoid:

```js
useCachePlugin({
  onWrite({ key }) {
    // Avoid heavy synchronous work in hooks
    localStorage.setItem("last-write", JSON.stringify({ key, at: Date.now() }));
  },
});
```

## **9.2 Do not log sensitive values**

Most facade hooks expose keys, not full values. Keep it that way in custom plugins.

```js
useCachePlugin({
  onRead({ key, hit }) {
    console.debug("[cache read]", { key: String(key), hit });
  },
});
```

## **9.3 Remember plugin registration rebuilds the default cache**

Register plugins during bootstrap, not during frequent UI updates.

---

# **10. Bulk Operation Checklist**

Use the cooperative APIs for large operations.

## **10.1 Configure scheduler for bulk-heavy apps**

```js
import { configureScheduler } from "./cache.js";

configureScheduler({
  mode: "idle",
  sliceMs: 8,
  maxOpsPerTick: 500,
});
```

## **10.2 Prefer `invalidateMany()` over manual loops**

Good:

```js
await invalidateMany({
  keys: thousandsOfKeys,
});
```

Avoid:

```js
for (const key of thousandsOfKeys) {
  invalidate(key);
}
```

`invalidateMany()` yields between chunks. Your manual loop does not.

## **10.3 Remember `tag()` and `untag()` rewrite entries**

Tagging is not metadata-only in this facade.

```js
await tag(["post:1", "post:2"], ["posts"]);
```

This reads and re-sets each entry, which resets TTL.

---

# **11. Production Testing Checklist**

Before shipping cache-backed functionality, test these cases.

## **11.1 Cache hit / miss behavior**

```js
set("test:key", "value");

console.assert(get("test:key") === "value");
console.assert(get("missing:key") === undefined);
```

## **11.2 TTL expiration behavior**

```js
configureDefaultCache({ ttl: 20, swr: 0 });

set("ttl:test", "value");

setTimeout(() => {
  console.log("after ttl:", get("ttl:test"));
}, 50);
```

Expected:

```txt
after ttl: undefined
```

depending on underlying sweep/access behavior.

## **11.3 Prefetch dedupe**

```js
let calls = 0;

const fetcher = async () => {
  calls++;
  return { ok: true };
};

await Promise.all([
  prefetch("dedupe:test", fetcher),
  prefetch("dedupe:test", fetcher),
]);

console.log("fetch calls:", calls);
```

Expected:

```txt
fetch calls: 1
```

within the configured dedupe window.

## **11.4 Snapshot / hydrate round trip**

```js
set("ssr:test", { ok: true });

const snap = snapshot();

invalidate("ssr:test");

await hydrate(snap);

console.log(get("ssr:test"));
```

Expected:

```js
{ ok: true }
```

## **11.5 Cross-tab invalidation**

Open two tabs and test:

```js
invalidate("some:key");
```

Verify the other tab receives the adapter message or reflects invalidated state, depending on your configured cross-tab layer.

---

# **12. Known Caveats Recap**

| Caveat                                                                  | Production Impact                                | Recommended Response                                                    |
| ----------------------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------- |
| `tag()` / `untag()` reset TTL                                           | Freshness timers restart                         | Apply tags during initial `set()` when possible                         |
| `prefetch(..., { ttl: 0 })` falls back to policy TTL                    | Cannot force no-cache via facade prefetch option | Use `getDefaultCache().prefetch(...)` directly or set policy TTL to `0` |
| Function target in `subscribe()` becomes selector mode                  | Predicate subscriptions may be misinterpreted    | Use underlying cache `.subscribe()` for predicate subscriptions         |
| String invalidation can mean key or tag                                 | Potential ambiguity                              | Use distinct naming conventions                                         |
| Namespace policies are stored but not auto-applied by namespace methods | Per-namespace TTL may not behave as expected     | Pass TTL per call or use independent `createCache()` instances          |
| Non-primitive keys may not hydrate as original key objects              | SSR/persistence mismatch                         | Prefer string keys                                                      |
| Plugin hooks may fire through facade and underlying mapping             | Possible double-count metrics                    | Dedupe metrics if needed                                                |
| Cross-tab adapter does not add `_from` automatically                    | Potential self-echo                              | Add `_from` in your adapter                                             |

---

# **13. Final Quality Gate**

Use this checklist before considering a production integration complete.

| Requirement                                       | Status |
| ------------------------------------------------- | ------ |
| Default cache configured before first use         | ☐      |
| TTL/SWR chosen per data type                      | ☐      |
| Sensitive data excluded from persistence          | ☐      |
| Logout/user-switch invalidation implemented       | ☐      |
| Namespaces used for feature isolation             | ☐      |
| String keys preferred for SSR/persistence         | ☐      |
| Bulk scheduler configured for large invalidations | ☐      |
| Persistence keys versioned                        | ☐      |
| Cross-tab behavior explicitly tested              | ☐      |
| Plugins registered only during bootstrap          | ☐      |
| Debug hooks removed or minimized in production    | ☐      |
| Snapshot/hydrate round trip tested                | ☐      |

---

# **14. Chapter Summary**

A production-ready `cache.js` integration is mostly about discipline:

* configure early
* use stable string keys
* keep persistence opt-in
* keep cross-tab behavior explicit
* use cooperative bulk operations
* keep plugins lightweight
* test snapshot/hydrate and invalidation flows

The module gives you a powerful caching facade, but production correctness comes from choosing clear keys, clear policies, and clear invalidation boundaries.

---

Reply: **“Begin Chapter 18”** to continue.

# **RawNode Reactive Cache — `resources/assets/js/reactive/libs/cache.js` Documentation**

## **CHAPTER 20 — Operational Runbooks & Production Incident Response**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter turns the `cache.js` API into **production runbooks**: repeatable procedures your team can use when something goes wrong in a deployed app.

It covers:

* Cache warmup failures
* Stale data incidents
* Hydration mismatch investigations
* Persistence/quota issues
* Cross-tab sync failures
* Large invalidation waves
* Debug logging without damaging performance
* Safe recovery procedures

> Note
> This chapter uses only APIs confirmed in `cache.js` and its provided internal dependencies. Where a procedure uses lower-level methods from `getDefaultCache()`, it is labeled clearly.

---

# **2. Operational Philosophy**

`cache.js` is intentionally **best-effort** in many places:

* Plugin errors are swallowed.
* Event handlers are swallowed.
* Persistence adapter errors are swallowed.
* Cross-tab adapter publish/subscribe errors are swallowed.
* Hydration errors during rebuild are swallowed.

That design keeps applications resilient, but it also means production teams should add their own lightweight visibility.

The operational rule is:

> **Use the cache facade for app behavior. Use plugins, events, snapshots, and `getDefaultCache()` for inspection.**

---

# **3. Production Observability Baseline**

## **3.1 Install a minimal error sink**

Use `useCachePlugin()` once during bootstrap.

```js
import { useCachePlugin } from "./cache.js";

export const stopCacheOpsPlugin = useCachePlugin({
  onError(error, ctx) {
    console.warn("[cache:error]", {
      ctx,
      message: error?.message || String(error),
    });
  },

  onFetchEnd({ key, ok, error }) {
    if (!ok) {
      console.warn("[cache:fetch-failed]", {
        key: String(key),
        message: error?.message || String(error),
      });
    }
  },

  onHydrate({ size }) {
    console.info("[cache:hydrate]", { size });
  },
});
```

## **3.2 Add event bus probes only when needed**

The facade event bus is useful for short-lived diagnostics.

```js
import { on } from "./cache.js";

export function enableCacheEventProbe() {
  const offFetchStart = on("fetch:start", ({ key }) => {
    console.debug("[cache bus] fetch:start", String(key));
  });

  const offFetchEnd = on("fetch:end", ({ key, ok }) => {
    console.debug("[cache bus] fetch:end", String(key), ok);
  });

  const offInvalidate = on("invalidate", ({ matcher, count }) => {
    console.debug("[cache bus] invalidate", matcher, count);
  });

  return () => {
    offFetchStart();
    offFetchEnd();
    offInvalidate();
  };
}
```

> Tip
> Keep event probes temporary. They run synchronously and can become noisy in high-traffic flows.

---

# **4. Runbook: Cache Warmup / Prefetch Fails**

## **4.1 Symptom**

A route, widget, or resource repeatedly loads from network even though `prefetch()` is being called.

Common signs:

* `get(key)` returns `undefined`.
* `prefetch()` rejects.
* `fetch:end` emits `{ ok:false }`.
* UI re-fetches on every navigation.

---

## **4.2 Likely causes**

| Cause                       | Explanation                                                                     |
| --------------------------- | ------------------------------------------------------------------------------- |
| Fetcher throws              | `prefetch()` rethrows failed fetcher errors                                     |
| Wrong key                   | `prefetch()` and `get()` are not using the same normalized key                  |
| TTL too short               | Entry expires before the next read                                              |
| `ttl: 0` confusion          | Facade `prefetch(..., { ttl: 0 })` falls back to policy TTL                     |
| Namespace mismatch          | `withNamespace("x").prefetch("a")` stores `x::a`; plain `get("a")` won’t see it |
| Hydrate happened after read | UI read occurred before cache was hydrated                                      |

---

## **4.3 Diagnostic procedure**

```js
import {
  get,
  getDefaultCache,
  on,
} from "./cache.js";

const off = on("fetch:end", ({ key, ok, error }) => {
  console.log("[diagnostic] fetch:end", {
    key,
    ok,
    error: error?.message || String(error || ""),
  });
});

const cache = getDefaultCache();

console.log("policy:", cache.policy?.value?.());
console.log("info:", cache.info?.());
console.log("keys:", cache.keys?.()?.());

console.log("value:", get("your:key"));

off();
```

---

## **4.4 Recovery**

Use a forced explicit prefetch and inspect the result.

```js
import { prefetch, get } from "./cache.js";

const key = "route:/dashboard";

try {
  const value = await prefetch(
    key,
    async (signal) => {
      const res = await fetch("/api/dashboard", { signal });
      if (!res.ok) throw new Error(`dashboard_${res.status}`);
      return res.json();
    },
    {
      ttl: 30_000,
      reason: "manual-recovery-prefetch",
    }
  );

  console.log("prefetched:", value);
  console.log("cached:", get(key));
} catch (error) {
  console.error("prefetch failed:", error);
}
```

---

# **5. Runbook: Stale Data Incident**

## **5.1 Symptom**

Users see old data after an update, logout, role change, or route transition.

---

## **5.2 Immediate mitigation**

Invalidate affected keys/tags.

```js
import {
  invalidate,
  invalidateMany,
  invalidateTag,
} from "./cache.js";

// Exact key:
invalidate("user:42");

// Tag:
invalidateTag("users");

// Bulk:
await invalidateMany({
  keys: ["auth::session", "users::me"],
  tags: ["route", "users"],
});
```

---

## **5.3 Strong mitigation for identity transitions**

On logout, tenant switch, or permission change, use a hard boundary.

```js
import {
  invalidateMany,
  getDefaultCache,
} from "./cache.js";

export async function clearIdentityScopedCache() {
  await invalidateMany({
    tags: ["auth", "users", "private", "route"],
    keys: [
      "auth::session",
      "auth::csrf",
      "users::me",
    ],
  });

  // Lower-level cache instance API.
  // Use intentionally when identity boundaries require a hard clear.
  getDefaultCache().clear("all");
}
```

> Warning
> If persistence is enabled, clearing memory may not remove persisted snapshots. Also rotate or clear your persistence key/backend.

---

## **5.4 Long-term fix**

Create clearer invalidation ownership:

```js
// At write time, tag related entries.
set("post:1", post, { tags: ["posts"] });
set("post:2", post, { tags: ["posts"] });

// Later:
invalidateTag("posts");
```

Avoid applying tags later with `tag()` if TTL preservation matters, because `tag()` rewrites entries and resets TTL.

---

# **6. Runbook: SSR / Hydration Mismatch**

## **6.1 Symptom**

Server-rendered data appears briefly, then disappears or refetches immediately on the client.

---

## **6.2 Likely causes**

| Cause                             | Explanation                                                    |
| --------------------------------- | -------------------------------------------------------------- |
| Hydrate runs too late             | UI reads before `hydrate()` completes                          |
| Non-primitive keys                | Object/array keys may hydrate back as hash strings             |
| Snapshot contains non-JSON values | Values may not round-trip through JSON safely                  |
| Different server/client keys      | Server used `route:/x`, client reads `route::/x` or vice versa |
| TTL expired immediately           | Snapshot entries may expire quickly after hydration            |

---

## **6.3 Diagnostic procedure**

On the server:

```js
import { snapshot } from "./cache.js";

const snap = snapshot();

console.log("server snapshot size:", snap.entries?.length || 0);
console.log("server snapshot keys:", snap.entries?.map((entry) => entry[0]));
```

On the client:

```js
import {
  hydrate,
  getDefaultCache,
} from "./cache.js";

await hydrate(window.__RNR_CACHE__);

const cache = getDefaultCache();

console.log("client cache info:", cache.info?.());
console.log("client keys:", cache.keys?.()?.());
```

---

## **6.4 Recovery pattern**

Hydrate before mounting or rendering.

```js
import { hydrate } from "./cache.js";

async function boot() {
  const el = document.getElementById("__RNR_CACHE__");
  const snap = el ? JSON.parse(el.textContent || "null") : null;

  await hydrate(snap);

  // Mount/render after hydration.
  await import("./mount-app.js");
}

boot();
```

---

# **7. Runbook: Persistence or Quota Problems**

## **7.1 Symptom**

Cache survives in memory but not reloads, or persistent snapshot restore fails.

---

## **7.2 Likely causes**

| Cause                             | Explanation                                                  |
| --------------------------------- | ------------------------------------------------------------ |
| No persistence adapter registered | `snapshot({ persistKey })` only saves when an adapter exists |
| Missing `persistKey`              | Adapter save/load only runs when `persistKey` is provided    |
| IndexedDB unavailable             | Some environments block or disable IDB                       |
| Quota exceeded                    | Browser storage quota may be full                            |
| Snapshot too large                | Large values produce large snapshots                         |
| Adapter error swallowed           | Facade catches persistence errors silently                   |

---

## **7.3 Diagnostic procedure**

Use re-exported storage helpers.

```js
import {
  estimateIDBUsage,
  listIDBKeys,
  sweepExpired,
  compactIDB,
} from "./cache.js";

console.log("storage estimate:", await estimateIDBUsage());

console.log(
  "keys:",
  await listIDBKeys("rawnode-reactive-cache", {
    store: "kv",
    prefix: "",
    limit: 100,
  })
);

console.log("swept:", await sweepExpired("rawnode-reactive-cache"));
console.log("compacted:", await compactIDB("rawnode-reactive-cache"));
```

---

## **7.4 Recovery**

Re-register a known-good adapter and verify a round trip.

```js
import {
  registerPersistenceAdapter,
  snapshot,
  hydrate,
  set,
  get,
} from "./cache.js";

const mem = new Map();

registerPersistenceAdapter({
  save(key, snap) {
    console.log("saving", key, snap);
    mem.set(key, snap);
  },

  load(key) {
    console.log("loading", key);
    return mem.get(key) || null;
  },
});

set("persistence:test", { ok: true });

snapshot({ persistKey: "ops:test" });

await hydrate(null, { persistKey: "ops:test" });

console.log(get("persistence:test"));
```

If this works, the facade is fine; the issue is in the real storage backend or quota state.

---

# **8. Runbook: Cross-Tab Sync Fails**

## **8.1 Symptom**

One tab invalidates or writes cache data, but another tab remains stale.

---

## **8.2 First checks**

```js
console.log("BroadcastChannel:", typeof BroadcastChannel === "function");
console.log("localStorage:", typeof localStorage !== "undefined");
```

Also verify whether you are expecting:

* write propagation from underlying cache broadcast, or
* invalidation propagation from a registered cross-tab adapter.

These are not the same mechanism.

---

## **8.3 Diagnostic cross-tab adapter**

```js
import {
  registerCrossTabAdapter,
  invalidate,
} from "./cache.js";

const channel = new BroadcastChannel("cache-ops-debug");
const INSTANCE = Math.random().toString(36).slice(2);

registerCrossTabAdapter({
  publish(msg) {
    const outgoing = {
      ...msg,
      _from: INSTANCE,
      sentAt: Date.now(),
    };

    console.log("[x-tab publish]", outgoing);
    channel.postMessage(outgoing);
  },

  subscribe(fn) {
    const handler = (event) => {
      console.log("[x-tab receive]", event.data);

      const msg = event.data;
      if (!msg || msg._from === INSTANCE) return;

      fn(msg);
    };

    channel.addEventListener("message", handler);

    return () => {
      channel.removeEventListener("message", handler);
    };
  },
});

invalidate("debug:key");
```

Open two tabs and run the same module. Verify that the second tab logs the received message.

---

## **8.4 Recovery**

Prefer simple serializable invalidation messages:

```js
await invalidateMany({
  keys: ["auth::session", "users::me"],
  tags: ["route", "users"],
});
```

Avoid predicate matchers for cross-tab sync:

```js
// Avoid for cross-tab:
invalidate((key) => String(key).startsWith("users::"));
```

---

# **9. Runbook: Bulk Invalidation Causes Jank**

## **9.1 Symptom**

UI freezes when logging out, switching workspace, invalidating thousands of items, or applying tag operations.

---

## **9.2 Likely causes**

| Cause                         | Explanation                                        |
| ----------------------------- | -------------------------------------------------- |
| Manual invalidation loop      | `for (...) invalidate(k)` does not yield           |
| `maxOpsPerTick` too high      | Too much work happens in one event-loop turn       |
| Scheduler mode too aggressive | `"microtask"` can still monopolize responsiveness  |
| Tag/untag large sets          | `tag()` and `untag()` rewrite values and reset TTL |

---

## **9.3 Recovery**

Tune the facade scheduler and use `invalidateMany()`.

```js
import {
  configureScheduler,
  invalidateMany,
} from "./cache.js";

configureScheduler({
  mode: "idle",
  sliceMs: 8,
  maxOpsPerTick: 250,
});

await invalidateMany({
  keys: Array.from({ length: 20_000 }, (_, i) => `item:${i}`),
});
```

---

## **9.4 Best practice**

Use tag-based invalidation for broad domains:

```js
set("post:1", post1, { tags: ["posts"] });
set("post:2", post2, { tags: ["posts"] });

invalidateTag("posts");
```

---

# **10. Runbook: Cache Metrics Look Wrong**

## **10.1 Symptom**

Hit/miss/write counters appear duplicated or inconsistent.

---

## **10.2 Likely causes**

| Cause                                                 | Explanation                                        |
| ----------------------------------------------------- | -------------------------------------------------- |
| Plugin hooks fire through facade and internal mapping | Some hooks can fire from multiple paths            |
| Observer wraps default cache methods                  | Selector observer can add instrumentation behavior |
| `get()` touches LRU                                   | Analytics reads may alter recency                  |
| `undefined` values read as misses                     | The facade treats `undefined` as not present       |

---

## **10.3 Diagnostic approach**

Use the underlying cache stats and dedupe plugin-level metrics.

```js
import {
  getDefaultCache,
  useCachePlugin,
} from "./cache.js";

const cache = getDefaultCache();

console.log("stats:", {
  hits: cache.stats?.hits?.(),
  misses: cache.stats?.misses?.(),
  sets: cache.stats?.sets?.(),
  updates: cache.stats?.updates?.(),
});

const seen = new Set();

const stop = useCachePlugin({
  onRead(ctx) {
    const id = JSON.stringify({
      key: String(ctx.key),
      hit: ctx.hit,
      miss: ctx.miss,
    });

    if (seen.has(id)) return;
    seen.add(id);

    queueMicrotask(() => seen.delete(id));

    console.log("[deduped read]", ctx);
  },
});
```

---

# **11. Runbook: Emergency “Safe Mode” Cache Configuration**

## **11.1 Scenario**

You suspect cache behavior is causing production issues and want to reduce caching features temporarily without removing the module.

---

## **11.2 Safe mode configuration**

```js
import {
  configureDefaultCache,
  configureScheduler,
} from "./cache.js";

configureDefaultCache({
  ttl: 0,
  swr: false,
  dedupeInterval: 0,

  persist: false,
  broadcast: false,

  maxSize: 100,
  maxBytes: Infinity,

  offline: {
    queue: false,
  },

  schedule: {
    mode: "microtask",
    sliceMs: 7,
  },
});

configureScheduler({
  mode: "microtask",
  sliceMs: 7,
  maxOpsPerTick: 256,
});
```

## **11.3 What safe mode does**

* Minimizes TTL/SWR behavior.
* Disables persistence.
* Disables broadcast.
* Disables offline queue behavior through `offline.queue: false`.
* Lowers max entry count.
* Keeps the facade usable.

> Note
> If the default cache already exists, this configuration rebuilds it and attempts to hydrate the previous snapshot into the new instance. For a true hard reset, call `getDefaultCache().clear("all")` after configuration.

---

# **12. Runbook Summary Table**

| Incident               | First Action                        | Deep Diagnostic                     | Recovery                            |
| ---------------------- | ----------------------------------- | ----------------------------------- | ----------------------------------- |
| Prefetch fails         | Listen to `fetch:end`               | Check fetcher, key, policy          | Re-prefetch with explicit TTL       |
| Stale data             | `invalidate()` / `invalidateMany()` | Inspect tags/keys                   | Add tag-based invalidation          |
| Hydration mismatch     | Hydrate before mount                | Compare server/client snapshot keys | Use string keys                     |
| Persistence failure    | Verify adapter + `persistKey`       | Use IDB helpers                     | Compact/sweep or rotate key         |
| Cross-tab failure      | Check BroadcastChannel              | Add logging adapter                 | Use serializable key/tag messages   |
| Bulk jank              | Use `invalidateMany()`              | Tune scheduler                      | Lower `maxOpsPerTick`, use `"idle"` |
| Bad metrics            | Inspect `cache.stats`               | Dedupe plugin hooks                 | Keep diagnostics temporary          |
| Cache suspected unsafe | Apply safe mode                     | Hard clear if needed                | Re-enable features gradually        |

---

# **13. Chapter Summary**

Production incidents are easiest to handle when you separate the cache into clear layers:

* **Facade behavior**: `get`, `set`, `prefetch`, `mutate`, `invalidate`
* **Policy**: TTL, SWR, dedupe, persistence, broadcast
* **Bulk scheduling**: `configureScheduler()`
* **Inspection**: plugins, event bus, `getDefaultCache()`
* **Persistence**: adapter + storage helpers
* **Cross-tab**: underlying broadcast vs explicit adapter

The safest operational pattern is:

1. Add lightweight observability.
2. Use clear string keys and tags.
3. Prefer `invalidateMany()` for broad changes.
4. Hydrate before rendering.
5. Persist and broadcast only when you explicitly need them.
6. Keep a safe-mode configuration ready.

---

Reply: **“Begin Chapter 21”** to continue.

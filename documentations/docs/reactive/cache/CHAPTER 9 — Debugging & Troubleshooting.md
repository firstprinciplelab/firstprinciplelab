# **RawNode Reactive Cache — `cache.js` Documentation**

## **CHAPTER 9 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`cache.js` is intentionally **fast**, **thin**, and **best-effort**:

* Many operations are wrapped in `try/catch` to avoid breaking the UI.
* Several features are **optional** (cross-tab, persistence adapter, observer).
* Some “observability” hooks exist, but you **must opt in** (plugins, event bus, observer metrics, underlying cache stats).

This chapter gives you a **production-ready debugging playbook**:

* How to **log** and **trace** cache behavior (reads/writes/fetch/invalidate/hydrate).
* How to **inspect** effective policy + runtime stats.
* How to diagnose **subscriptions**, **namespacing**, **tags**, **persistence**, and **cross-tab** behavior.
* A concrete **Symptom → Cause → Fix** troubleshooting matrix.

> Note
> The façade (`cache.js`) is designed to never crash your app. That’s great for UX, but it also means some failures are **silent** unless you explicitly add instrumentation.

---

# **2. Your Observability Surfaces (What You Can See + How)**

`cache.js` offers multiple layers of visibility. Use the one that matches what you’re trying to answer.

## **2.1 Observability Surface Map**

| Surface                            | What you learn                                                                 |                             Best for |        Cost |
| ---------------------------------- | ------------------------------------------------------------------------------ | -----------------------------------: | ----------: |
| `useCachePlugin(plugin)`           | Hook-style instrumentation across default-cache operations                     |     logging + metrics + audit trails |         Low |
| `on(name, fn)` event bus           | Facade-level events like `write`, `invalidate`, `hydrate`, `fetch:*`           |   app-level tracing, debugging flows |         Low |
| `getDefaultCache()`                | Full underlying cache instance (`stats`, `policy`, `serialize/hydrate`, etc.)  | deep introspection, devtools overlay |      Medium |
| `subscribe(target, cb, opts)`      | Pattern subscriptions, *and* selector subscriptions when observer is available |   reactive debugging + derived views |      Medium |
| `createCacheObserver(cache, opts)` | High-power selector/watch/metrics + cooperative scheduling                     |         complex debugging dashboards | Medium–High |
| `storage.js` re-exports            | IDB quota/keys/snapshots/broadcast introspection                               |      persistence + storage debugging |      Medium |

> Tip
> Start with **event bus + a small plugin**. Escalate to `getDefaultCache()` and `createCacheObserver()` only when you need deeper state + derived selectors.

---

# **3. Quick Debug Toolkit (Copy/Paste)**

This snippet gives you immediate visibility without modifying your framework internals.

```js
// debug-cache.js
import {
  configureDefaultCache,
  configureScheduler,
  getDefaultCache,
  useCachePlugin,
  on,
} from "./cache.js";

// 1) Make behavior explicit for debugging
configureDefaultCache({
  ttl: 60_000,          // 1 min TTL (entries expire)
  swr: true,            // swr becomes ttl/2 when ttl > 0
  dedupeInterval: 200,  // inflight coalescing window
  maxSize: 1000,
  broadcast: false,     // turn on only when diagnosing cross-tab
  persist: false,       // turn on only when diagnosing persistence
});

// 2) Make bulk ops cooperative (invalidateMany/tag/untag)
configureScheduler({ mode: "microtask", sliceMs: 7, maxOpsPerTick: 1024 });

// 3) Plugin hooks (best-effort, never throw)
const stopPlugin = useCachePlugin({
  onRead(ctx) {
    // ctx: { key, hit } (facade), and may also be triggered by internal mapping
    console.debug("[cache] read", ctx);
  },
  onWrite(ctx) {
    console.debug("[cache] write", ctx);
  },
  onFetchStart({ key }) {
    console.debug("[cache] fetch:start", key);
  },
  onFetchEnd({ key, ok, error }) {
    console.debug("[cache] fetch:end", { key, ok, error });
  },
  onInvalidate({ matcher, count }) {
    console.debug("[cache] invalidate", { matcher, count });
  },
  onHydrate({ size }) {
    console.debug("[cache] hydrate", { size });
  },
  onPersist({ size }) {
    console.debug("[cache] persist(snapshot)", { size });
  },
  onSync(msg) {
    console.debug("[cache] sync(adapter)", msg);
  },
  onError(err, ctx) {
    console.error("[cache] error", ctx, err);
  },
});

// 4) Event bus (facade-level signals)
const offWrite = on("write", (e) => console.log("[bus] write", e));
const offInvalidate = on("invalidate", (e) => console.log("[bus] invalidate", e));
const offHydrate = on("hydrate", (e) => console.log("[bus] hydrate", e));
const offFetchStart = on("fetch:start", (e) => console.log("[bus] fetch:start", e));
const offFetchEnd = on("fetch:end", (e) => console.log("[bus] fetch:end", e));

// 5) Inspect underlying cache instance (deep introspection)
const c = getDefaultCache();

// policy.value and stats are signals in the underlying cache implementation
console.log("[cache] policy", c.policy?.value?.());
console.log("[cache] stats.hits", c.stats?.hits?.());
console.log("[cache] stats.misses", c.stats?.misses?.());
console.log("[cache] info()", c.info?.());

// Cleanup when leaving a route/page
export function stopCacheDebug() {
  stopPlugin();
  offWrite();
  offInvalidate();
  offHydrate();
  offFetchStart();
  offFetchEnd();
}
```

> Warning
> `useCachePlugin()` hooks can fire **more than once** for certain actions (especially `onRead` / `onWrite`) because plugins are bound both:
>
> * via the façade wrappers (`cache.js` calls your plugin), and
> * via the underlying cache’s internal plugin mapping.
>
> For pure logging this is fine; for metrics you should de-dupe (see §6.3).

---

# **4. Events & Hooks You Can Rely On**

## **4.1 Facade Event Bus Names**

These are emitted by `cache.js` itself:

| Event name    | Emitted by                          | Payload shape (confirmed) |
| ------------- | ----------------------------------- | ------------------------- |
| `fetch:start` | `prefetch()`                        | `{ key }`                 |
| `fetch:end`   | `prefetch()`                        | `{ key, ok, error? }`     |
| `write`       | `set()`                             | `{ key }`                 |
| `mutate`      | `mutate()`                          | `{ key }`                 |
| `invalidate`  | `invalidate()` / `invalidateMany()` | `{ matcher, count }`      |
| `hydrate`     | `hydrate()`                         | `{ size }`                |

> Tip
> If you want a *single source of truth* for “what the façade is doing”, the event bus is often cleaner than plugin hooks.

## **4.2 Default-Cache Plugin Hooks**

`useCachePlugin(plugin)` accepts an object with these optional hooks:

* `onInit(ctx)`
* `onRead(ctx)`
* `onWrite(ctx)`
* `onFetchStart(ctx)`
* `onFetchEnd(ctx)`
* `onInvalidate(ctx)`
* `onPersist(ctx)`
* `onHydrate(ctx)`
* `onSync(ctx)`
* `onError(err, ctx)`

> Note
> Hook payload shapes vary by callsite:
>
> * `prefetch()` sends `{ key }`, `{ key, ok, error? }`
> * `get()` sends `{ key, hit }`
> * `set()` sends `{ key }`
> * `mutate()` sends `{ key, kind: "mutate" }`
> * `invalidate()` sends `{ matcher, count }`
> * `snapshot()` / `hydrate()` send `{ size }`
>
> If you need strict schemas, normalize inside your plugin.

---

# **5. Troubleshooting Matrix (Symptom → Cause → Fix)**

Use this table as your first response playbook in production.

| Symptom                                                                   | Likely Cause                                                                                                      | Fix                                                                                                                                                       |                                                                                 |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `prefetch()` throws `Error("no_fetcher")`                                 | You called `prefetch(key, undefined)` (no fetcher provided)                                                       | Always pass a fetcher: `prefetch(key, (signal) => fetch(...,{signal}))`                                                                                   |                                                                                 |
| `subscribe(selectorFn, cb)` never fires                                   | Internal observer failed to initialize, so selector subscriptions aren’t available                                | Create your own observer: `createCacheObserver(getDefaultCache(), ...)` and use `observer.select(...)`, or use `getDefaultCache().subscribe(pattern, cb)` |                                                                                 |
| Pattern subscriptions give “weird” payloads                               | `cache.js` forwards to the underlying cache’s `subscribe()` which emits **event objects** (type/key/value/prev/…) | Treat the callback payload as an *event object*; don’t assume `{key,value}` only                                                                          |                                                                                 |
| Cross-tab “broadcast” does nothing                                        | Browser lacks `BroadcastChannel` (ReactiveMap cross-tab has no LS fallback)                                       | Verify `typeof BroadcastChannel === "function"`. If unavailable, use a **custom adapter** via `registerCrossTabAdapter()`                                 |                                                                                 |
| You expected `snapshot()` to persist automatically, but nothing was saved | `snapshot()` only uses `_PERSIST_ADAPTER` when you pass `opts.persistKey`                                         | Register adapter **and** call: `snapshot({ persistKey: "my-key" })`                                                                                       |                                                                                 |
| `hydrate(null, { persistKey })` doesn’t load anything                     | No persistence adapter registered, or adapter `.load()` failed (swallowed)                                        | Ensure `registerPersistenceAdapter(adapter)` is called before hydrate; add plugin `onError` for visibility                                                |                                                                                 |
| `tag()` / `untag()` unexpectedly changes expiry behavior                  | Tagging is implemented via `set()` which **resets TTL** (documented caveat)                                       | Don’t use tags as a “metadata-only patch”. If TTL preservation matters, prefer storing tags in your value or redesign invalidation                        |                                                                                 |
| `invalidateMany({ predicate })` doesn’t propagate cross-tab               | Predicates/functions aren’t safely serializable; adapter publish may fail silently                                | Prefer `{ keys: [...] }` or `{ tags: [...] }` for cross-tab invalidation                                                                                  |                                                                                 |
| `maxBytes` behaves strangely with large values                            | `maxBytes` is coerced with `                                                                                      | 0` when finite → 32‑bit integer behavior                                                                                                                  | Use `Infinity` or keep `maxBytes` ≤ ~2GB; test with your expected payload sizes |
| Namespaced keys “don’t match” across calls                                | `withNamespace()` stringifies non-primitive keys via a stable-ish serializer that **does not support cycles**     | Use primitives for keys. For object keys, ensure they’re JSON-like and non-cyclic                                                                         |                                                                                 |

> Warning
> Many internal failures are swallowed (`catch {}`) by design. If you’re diagnosing something “mysteriously not happening”, add a plugin `onError()` and/or explicit logging around your adapters/fetchers.

---

# **6. Common Debugging Patterns (With Fixes)**

## **6.1 “Is my cache actually storing anything?”**

Use the underlying cache’s structural snapshot:

```js
import { getDefaultCache, set, get } from "./cache.js";

set("k", { ok: true });

console.log("get(k) ->", get("k"));

const c = getDefaultCache();
console.log("info()", c.info());           // { size, keys }
console.log("keys()", c.keys()());         // signal of keys array
console.log("size()", c.size()());         // signal of size number
```

✅ Confirmed: `getDefaultCache()` exposes `info()`, `keys()` and `size()` from the underlying cache instance.

---

## **6.2 “Why is my derived selector subscription not firing?”**

### What’s happening

`cache.js` only supports `subscribe(selectorFn, cb)` **if** the internal `_observer` exists.

If `_observer` is `null` (failed to initialize), the façade will skip selector wiring and fall back to the underlying cache subscription (which is **not selector-based**).

### Fix: Create your own observer (recommended for debugging)

```js
import { getDefaultCache, createCacheObserver } from "./cache.js";

const cache = getDefaultCache();

const obs = createCacheObserver(cache, {
  schedule: "microtask",
  budgetMs: 7,
  emitHits: true,
});

const derived = obs.select((get) => {
  return {
    user: get("user"),
    token: get("auth:token"),
  };
});

const stop = derived.subscribe((v) => {
  console.log("derived changed:", v);
});

// later
stop();
```

> Tip
> Use `createCacheObserver()` for debugging dashboards and complex derived state. Use the façade `subscribe()` for simpler app-level subscriptions.

---

## **6.3 De-duping plugin hooks (so you don’t double-count)**

Because `useCachePlugin()` may run hooks from multiple internal pathways, use a tiny de-duper.

```js
import { useCachePlugin } from "./cache.js";

const seen = new Set();

const stop = useCachePlugin({
  onRead({ key, hit }) {
    const id = `read:${key}:${hit ? 1 : 0}`;
    if (seen.has(id)) return;
    seen.add(id);
    queueMicrotask(() => seen.delete(id));

    console.debug("[deduped] read", { key, hit });
  },
});
```

---

# **7. Diagnosing Cross-Tab Behavior**

## **7.1 Quick environment check**

```js
console.log("BroadcastChannel:", typeof BroadcastChannel === "function");
console.log("localStorage:", typeof localStorage !== "undefined");
```

✅ Confirmed behavior:

* The underlying cache’s cross-tab relies on BroadcastChannel availability (ReactiveMap layer).
* Many cross-tab operations in `cache.js` are best-effort and will silently no-op if unsupported.

## **7.2 Minimal cross-tab test (2 tabs)**

**Tab A:**

```js
import { configureDefaultCache, set } from "./cache.js";

configureDefaultCache({ broadcast: true });

set("x", Date.now());
```

**Tab B:**

```js
import { configureDefaultCache, get, on } from "./cache.js";

configureDefaultCache({ broadcast: true });

on("write", ({ key }) => console.log("bus write", key));

setInterval(() => {
  console.log("x =", get("x"));
}, 1000);
```

If `BroadcastChannel` is available and cross-tab is wired underneath, you should see the value reflect across tabs.

> Warning
> If BroadcastChannel is missing, cross-tab may appear “enabled” but not actually sync. In that case, use `registerCrossTabAdapter()`.

## **7.3 Custom cross-tab adapter: how to debug it**

When using `registerCrossTabAdapter(adapter)`:

* Ensure your adapter actually calls subscribers.
* Log every publish/receive.
* Avoid sending functions (like predicate matchers) unless you know your channel supports them.

```js
import { registerCrossTabAdapter, invalidate } from "./cache.js";

const adapter = (() => {
  const bc = new BroadcastChannel("my-cache-channel");
  return {
    publish(m) {
      console.log("[x-tab publish]", m);
      bc.postMessage(m);
    },
    subscribe(fn) {
      const h = (e) => {
        console.log("[x-tab recv]", e.data);
        fn(e.data);
      };
      bc.addEventListener("message", h);
      return () => bc.removeEventListener("message", h);
    },
  };
})();

registerCrossTabAdapter(adapter);

// Now invalidations should publish through the adapter layer too:
invalidate("user");
```

> Note
> The façade’s adapter “self-echo suppression” checks a `msg._from` field, but the façade does not attach `_from` when publishing. If you see echo loops, you may need to add origin stamping inside your adapter.
> `⚠️ Needs verification` (adapter contracts are external and may differ per implementation).

---

# **8. Persistence Debugging**

`cache.js` has **two persistence stories**:

1. **Underlying persistence** (when you set `persist: true` in the default policy)
2. **Explicit snapshot persistence adapter** (via `registerPersistenceAdapter()` + `snapshot({ persistKey })`)

These are complementary — don’t confuse them.

## **8.1 Debugging explicit snapshot persistence**

```js
import {
  registerPersistenceAdapter,
  snapshot,
  hydrate,
  set,
  get,
} from "./cache.js";

// A minimal adapter (memory-only)
const mem = new Map();

registerPersistenceAdapter({
  save(key, snap) {
    console.log("[persist] save", key, snap);
    mem.set(key, snap);
  },
  load(key) {
    console.log("[persist] load", key);
    return mem.get(key) || null;
  },
});

set("k", "v");

// IMPORTANT: snapshot uses adapter ONLY if you pass persistKey
snapshot({ persistKey: "demo-snap" });

await hydrate(null, { persistKey: "demo-snap" });
console.log("k =", get("k"));
```

✅ Confirmed: `snapshot()` saves via adapter **only** when `opts.persistKey` is provided.

---

## **8.2 Debugging IndexedDB usage + contents (storage.js tools)**

Because `cache.js` re-exports storage helpers, you can inspect persistence state:

```js
import {
  estimateIDBUsage,
  listIDBKeys,
  exportIDBSnapshot,
} from "./cache.js";

console.log("usage/quota:", await estimateIDBUsage());

console.log("keys:", await listIDBKeys("rawnode-reactive-cache", { store: "kv", prefix: "" }));

const json = await exportIDBSnapshot("rawnode-reactive-cache", { prefix: "", limitBytes: 200_000 });
console.log("snapshot json:", json);
```

> Tip
> If you suspect quota pressure, try `compactIDB()` and `sweepExpired()` (also re-exported) before concluding “persistence is broken”.

---

# **9. Summary**

By design, `cache.js` favors **stability and non-blocking behavior** over loud failures. In production that’s usually the right tradeoff — but it means you should debug with intention:

* Use the **event bus** (`on(...)`) for clean, façade-level tracing.
* Use **plugins** (`useCachePlugin`) for hook-style auditing (and de-dupe if counting).
* Use `getDefaultCache()` to inspect real internal state: `policy.value()`, `stats`, `keys/size`, `serialize/hydrate`.
* Use `createCacheObserver()` when you need robust derived selectors + metrics.
* Debug cross-tab and persistence by validating environment support and using the re-exported storage tools.

---

Reply: **“Begin Chapter 10”** to continue.

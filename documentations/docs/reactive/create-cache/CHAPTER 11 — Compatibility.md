# **RawNode Reactive — `resources/assets/js/reactive/libs/create-cache.js` Documentation**

## **CHAPTER 11 — Compatibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Compatibility Overview**

`create-cache.js` (`createCache()`) is designed to be **build-free** and to run in both **browser** and **Node-like** environments (the file is explicitly linted for `browser` + `node`). ✅ Confirmed

This module is fundamentally a **reactive, SWR-aware cache facade** built on top of `createReactiveMap()` (from `reactive-map.js`), plus an optional integration point for `createOfflineQueue()` (from `offline-queue.js`). ✅ Confirmed

### **Compatibility philosophy**

`createCache()` is intentionally **progressive-enhancement friendly**:

* The core cache works with **just ES2020+** and the internal reactive engine.
* Advanced features (persistence, cross-tab syncing, idle scheduling, aborting fetches) are used **only when the runtime supports them**, and otherwise **degrade gracefully**.

> Note
> “Graceful degradation” in this codebase often means: **the feature becomes a no-op**, errors are **swallowed**, and `onError` / plugin error hooks may be called (depending on where the error occurred). ✅ Confirmed

---

# **2. Runtime Feature Matrix**

Below is the **practical** compatibility matrix for `createCache()` as implemented.

| Runtime capability                                              | Used for                                                                       | Required? | Fallback / behavior                                                                                |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------ | --------: | -------------------------------------------------------------------------------------------------- |
| **ESM (import/export)**                                         | Module loading (this file is ESM)                                              |     ✅ Yes | Without ESM you must bundle/transpile. The included UMD/global attach is commented out.            |
| **ES2020 primitives** (`Map`, `Set`, `WeakMap`, `Symbol`, etc.) | Key hashing (`stableStringify`), metadata maps, dedupe map, tags, etc.         |     ✅ Yes | No fallback. Target is ES2020+ by design.                                                          |
| `globalThis` (or `window`)                                      | Global env detection                                                           |     ✅ Yes | Falls back to `{}` if neither is available.                                                        |
| `Promise` / microtasks                                          | Scheduler modes + reactivity internals                                         |     ✅ Yes | Microtask path is assumed. (`queueMicrotask` is used in dependencies with a Promise fallback.)     |
| `requestAnimationFrame`                                         | Optional `schedule.mode: "raf"`                                                |      ❌ No | If missing, dependencies typically fall back to a microtask/setTimeout strategy.                   |
| `requestIdleCallback`                                           | Optional `schedule.mode: "idle"`                                               |      ❌ No | If missing, “idle” behaves like microtask/raf fallback (depends on internal scheduler).            |
| `AbortController`                                               | Prefetch/resource cancellation semantics                                       |      ❌ No | A stub controller is created; `signal` becomes an empty object (no true cancellation). ✅ Confirmed |
| `performance.now()`                                             | Timing (stats/measurements)                                                    |      ❌ No | Falls back to `Date.now()`. ✅ Confirmed                                                            |
| `addEventListener` + window lifecycle events                    | `staleOnFocus`, `staleOnReconnect` invalidation                                |      ❌ No | If absent, no listeners are installed. ✅ Confirmed                                                 |
| `document.visibilityState`                                      | “visible” check on `visibilitychange`                                          |      ❌ No | Only evaluated when that event fires; irrelevant outside document contexts. ✅ Confirmed            |
| `BroadcastChannel`                                              | Cross-tab messaging (via `reactive-map.js`)                                    |      ❌ No | If unavailable, cross-tab sync is disabled (no fallback is guaranteed). ✅ Confirmed                |
| `localStorage`                                                  | Persistence fallback (via `reactive-map.js`)                                   |      ❌ No | If unavailable, localStorage persistence is effectively disabled. ✅ Confirmed                      |
| `indexedDB`                                                     | Persistence “idb” driver (via `reactive-map.js` → dynamic import `storage.js`) |      ❌ No | If missing or import fails, persistence becomes best-effort/no-op. ✅ Confirmed                     |

> Warning
> The `createCache()` wrapper chooses the persistence driver using `HAS_BC ? "idb" : "localStorage"`. That means **“idb” is selected when `BroadcastChannel` exists**, but IndexedDB availability is still required in practice for actual persistence. ✅ Confirmed

---

# **3. Browser Environments**

### **3.1 Evergreen browsers (modern Chrome/Edge/Firefox/Safari)**

In modern browsers you can expect the full “headline” feature set to work:

* ✅ **SWR semantics** via `createReactiveMap()` (`ttl` + `swr`)
* ✅ **LRU by maxSize** (via `ReactiveMap.capacity`)
* ✅ **Cross-tab sync** when `{ broadcast: true }` *and* `BroadcastChannel` exists
* ✅ **Persistence** when `{ persist: true }` and runtime provides `indexedDB` (for the `"idb"` driver) or `localStorage` (for `"localStorage"`)

Recommended browser config (balanced defaults, production-friendly):

```js
import { createCache } from "./create-cache.js";

export const cache = createCache({
  ttl: 30_000,
  swr: 120_000,
  persist: true,
  persistKey: "myapp:v1",
  broadcast: true,
  maxSize: 2000,
  dedupeInterval: 250,
  schedule: { mode: "microtask", sliceMs: 7 },
});
```

### **3.2 Browsers without BroadcastChannel**

If `BroadcastChannel` is missing:

* `broadcast: true` won’t produce cross-tab sync (the underlying map will not be able to create a channel).
* Persistence will prefer `"localStorage"` because the wrapper’s driver selector uses `HAS_BC` (not `indexedDB` detection). ✅ Confirmed

Practical pattern:

```js
const cache = createCache({
  persist: true,
  broadcast: false,          // don’t rely on cross-tab in this environment
  persistKey: "myapp:v1",
});
```

### **3.3 Older browsers without AbortController**

If `AbortController` is missing:

* `prefetch()` and `resource.cancel()` will not truly cancel network requests.
* Your fetcher may still accept a “signal-like” object, but it won’t be a real `AbortSignal`. ✅ Confirmed

> Tip
> If you need cancellation semantics in older runtimes, make your fetcher cancellation-aware **without** relying solely on `AbortSignal` (e.g., “ignore late responses” by checking a token).

---

# **4. SSR / Node Compatibility**

`createCache()` is largely **SSR-safe** because:

* It does not touch the DOM directly during construction.
* Browser lifecycle listeners are only installed if `addEventListener` exists. ✅ Confirmed
* Persistence/cross-tab features are delegated to `reactive-map.js` and guarded by runtime checks. ✅ Confirmed

## **4.1 What degrades in SSR**

In typical Node SSR:

* `staleOnFocus` / `staleOnReconnect` listeners won’t be installed (no `addEventListener`).
* `BroadcastChannel`, `localStorage`, and `indexedDB` are typically unavailable → persistence and cross-tab sync become no-ops.
* `offline.queue` should remain disabled unless you explicitly want it.

Recommended SSR-safe configuration:

```js
import { createCache } from "./create-cache.js";

export function makeServerCache() {
  return createCache({
    persist: false,
    broadcast: false,
    staleOnFocus: false,
    staleOnReconnect: false,
    offline: { queue: false },
  });
}
```

## **4.2 SSR snapshot + client hydration**

`createCache()` exposes:

* `serialize()` → snapshot for embedding into HTML
* `hydrate(snapshot)` → restore from that snapshot

✅ Confirmed behavior:

* `serialize()` returns `{ v, entries }`, where:

  * `v` = underlying reactive-map version
  * `entries` = array of entries from `rx.toJSON()`, optionally filtered

### Server

```js
const cache = makeServerCache();

// ... fill cache during SSR ...
cache.set("user:42", { id: 42, name: "Ada" }, { tags: ["user"] });

const snap = cache.serialize({
  filter(key, value, meta) {
    // only serialize non-sensitive items
    return typeof key === "string" && key.startsWith("user:");
  },
});

// embed snap into HTML safely (example: JSON script tag)
```

### Client

```js
import { createCache } from "./create-cache.js";

const cache = createCache({
  persist: true,
  persistKey: "myapp:v1",
  broadcast: true,
});

cache.hydrate(window.__CACHE_SNAPSHOT__);
/* Cache is now warm before your UI mounts. */
```

> Warning
> Snapshots are only as safe as what you put into them. Anything serialized can be read by the client. If you cache secrets server-side, **do not serialize them**.

## **4.3 Key round-tripping constraints**

`serialize()`/`hydrate()` are delegated to the underlying reactive map snapshot format. ✅ Confirmed

That implies a critical portability rule:

* ✅ Best portability: **primitive keys** (`string`, `number`, `boolean`, `null`, etc.)
* ⚠️ Non-primitive keys (objects/arrays) do **not** round-trip by identity across processes; they serialize as a hash-backed entry format in the underlying map.

Practical guidance:

* Use **string keys** for anything you plan to serialize/hydrate.
* If you use object/array keys in-memory, treat them as **runtime-only** (not SSR snapshot-friendly).

---

# **5. Workers and Non-DOM Contexts**

`createCache()` does not require a DOM, but some options assume a window-like lifecycle.

### **5.1 Web Workers**

✅ Confirmed compatibility properties:

* No DOM manipulation required.
* Focus/visibility events aren’t meaningful; disable them.

Recommended worker config:

```js
const cache = createCache({
  staleOnFocus: false,
  staleOnReconnect: true, // online events may still exist in some contexts
});
```

### **5.2 Service Workers**

⚠️ Needs verification (environment-dependent):

* Some service worker runtimes expose `addEventListener` and `fetch` but not `document`.
* Your `visibilitychange` handler references `document.visibilityState` *inside the callback*; it won’t crash unless that event fires, but the event is not meaningful in SW contexts.

Practical hardening:

```js
const cache = createCache({
  staleOnFocus: false,     // avoid visibility/focus invalidation in SW contexts
  staleOnReconnect: true,  // online revalidation can still make sense
});
```

---

# **6. Bundlers, CSP, and Dynamic Imports**

### **6.1 Dynamic import for IDB persistence**

When the underlying reactive map uses `"idb"` persistence, it performs:

* `await import("./storage.js").catch(() => null)` ✅ Confirmed

This means:

* ✅ In native ESM browsers, it works when the module is served with correct MIME types.
* ⚠️ In some bundler/CSP environments, dynamic import chunking may behave differently.

**Failure mode (by design):**

* The import is best-effort; errors are swallowed.
* Persistence may silently become a no-op if the driver can’t be loaded. ✅ Confirmed

> Tip
> If you rely on IndexedDB persistence in production, validate it during QA by checking that cached values survive a full reload, and consider adding a cache plugin that counts `persistWrites`/`persistReads` (or logs persistence events) to detect misconfiguration.

### **6.2 Using from script tags**

This module is ESM-first. The commented-out global/UMD attach at the bottom is not active. ✅ Confirmed

So if you want to load it without bundling, use ESM script tags:

```html
<script type="module">
  import createCache from "/resources/assets/js/reactive/libs/create-cache.js";
  const cache = createCache();
  cache.set("hello", "world");
  console.log(cache.get("hello"));
</script>
```

---

# **7. WordPress / Multi-Instance Environments**

In WordPress (or any CMS) you often have:

* multiple pages sharing an origin,
* multiple “micro-apps” injected into the same page,
* persistent storage shared across scripts (localStorage / IDB key namespaces).

### **7.1 Namespace your persistence**

If you enable persistence, **always** set a unique `persistKey`:

```js
const cache = createCache({
  persist: true,
  persistKey: "wp:my-plugin:cache:v1",
  broadcast: false, // optional, enable only if you want cross-tab sync
});
```

### **7.2 Avoid accidental cross-app invalidation**

If multiple apps share the default `"rnr-cache"` namespace, they may overwrite each other’s persisted snapshots or compete in storage.

✅ Confirmed: default `persistKey` is `"rnr-cache"`.

---

# **8. Summary**

`createCache()` is compatible with:

* ✅ **Modern browsers** (full feature set: SWR + LRU + persistence + optional cross-tab)
* ✅ **Node/SSR** (core cache works; persistence/cross-tab/lifecycle invalidation degrade gracefully)
* ✅ **Non-DOM runtimes** (workers), with sensible option hardening

Compatibility is mostly governed by:

* **ESM + ES2020 support**
* Availability of optional primitives: `AbortController`, `BroadcastChannel`, `indexedDB`, `localStorage`, `requestIdleCallback`

---

Reply: **“Begin Chapter 12”** to continue.

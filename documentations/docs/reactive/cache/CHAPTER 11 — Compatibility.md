# **RawNode Reactive Cache — `resources/assets/js/reactive/libs/cache.js` Documentation**

## **CHAPTER 11 — Compatibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Compatibility at a Glance**

`cache.js` is **ESM-first** and targets **ES2020+** runtimes. It is designed to run in both:

* **Browser** environments (full feature set)
* **Node / SSR** environments (safe import + cache primitives; browser-only features degrade gracefully or become no-ops)

A lot of capability is *feature-detected*, not browser-detected: the module checks for APIs like `requestIdleCallback`, `BroadcastChannel`, and `indexedDB` and adjusts behavior accordingly.

> Note
> The **default cache singleton is lazily created** (only when you call `getDefaultCache()` or any default-cache operation like `get()`, `set()`, etc.). Importing the module itself is typically safe in SSR.

---

# **2. Runtime Targets & Module Format**

## **2.1 ESM is the supported module format (✅ Confirmed)**

This module uses native `import` / `export` and imports other local ESM modules (`./create-cache.js`, `./storage.js`, etc.). That means:

* Browsers must support `<script type="module">`
* Node must run in **ESM mode** (or be bundled/transpiled by your build system)

### **Browser usage (no build step)**

```html
<script type="module">
  import {
    configureDefaultCache,
    get,
    set,
    invalidate
  } from "/assets/js/reactive/libs/cache.js";

  configureDefaultCache({ ttl: 30_000 });

  set("hello", "world");
  console.log(get("hello")); // "world"

  invalidate("hello");
  console.log(get("hello")); // undefined
</script>
```

### **Node (SSR) usage**

If your SSR environment supports ESM:

```js
// server.mjs (or a project configured for ESM)
import { snapshot } from "./resources/assets/js/reactive/libs/cache.js";

// Safe: default cache is created only when snapshot() runs
const snap = snapshot();
```

> Warning
> If your Node environment is CommonJS-only (`require(...)`), you must either:
>
> * switch the server to ESM, or
> * bundle/transpile `cache.js` with your build pipeline.

---

# **3. Feature Support Matrix**

The table below lists the primary platform features `cache.js` (and its internal dependencies) may use, and what happens when they’re missing.

| Platform Feature                                | Used For                                      |           Required? | Fallback / Degradation                                                         |
| ----------------------------------------------- | --------------------------------------------- | ------------------: | ------------------------------------------------------------------------------ |
| ES2020 (`Map`, `Set`, `async/await`, etc.)      | Core runtime                                  |               ✅ Yes | No fallback (module targets ES2020)                                            |
| `globalThis`                                    | Global access                                 | ✅ Yes (practically) | Falls back to `window` or `{}` where possible                                  |
| `queueMicrotask`                                | Cooperative scheduling                        |         🟡 Optional | Falls back to `Promise.resolve().then(...)`                                    |
| `performance.now()`                             | Better slice timing                           |         🟡 Optional | Falls back to `Date.now()`                                                     |
| `requestAnimationFrame`                         | Scheduler mode `"raf"`                        |         🟡 Optional | Falls back to microtask yielding                                               |
| `requestIdleCallback`                           | Scheduler mode `"idle"`                       |         🟡 Optional | Falls back to microtask yielding                                               |
| `AbortController`                               | Fetch cancellation / singleflight             |         🟡 Optional | Stubbed controller is used; abort becomes best-effort/no-op                    |
| `addEventListener` + `document.visibilityState` | “stale on focus” behavior in underlying cache |         🟡 Optional | If listeners don’t exist, nothing is registered                                |
| `BroadcastChannel`                              | Cross-tab sync in underlying layers           |         🟡 Optional | Some cross-tab features become unavailable (see §4.3)                          |
| `localStorage`                                  | Persistence fallback (some layers)            |         🟡 Optional | Persistence becomes unavailable or no-op                                       |
| `indexedDB`                                     | IDB persistence / drivers                     |         🟡 Optional | Memory fallback driver used in some APIs; otherwise persistence is unavailable |
| `navigator.storage.estimate()`                  | Storage usage estimation                      |         🟡 Optional | Returns `{ usage: 0, quota: undefined }` (best-effort)                         |
| `TextEncoder` / `TextDecoder`                   | Efficient codec in IDB persistence            |         🟡 Optional | Byte conversion falls back to manual/string approaches                         |
| `crypto.subtle`                                 | Optional encryption in IDB persistence        |         🟡 Optional | Encryption silently disables (data stored unencrypted)                         |
| `CompressionStream` / `DecompressionStream`     | Optional compression in IDB persistence       |         🟡 Optional | Compression silently disables                                                  |

> Tip
> If you’re deploying into environments with partial feature support (older embedded browsers, constrained WebViews), prefer:
>
> * scheduler mode `"microtask"`
> * no cross-tab expectations
> * no IndexedDB reliance unless verified

---

# **4. Environment-Specific Notes**

## **4.1 Cooperative scheduling modes**

The cache facade supports cooperative yielding via a scheduler mode:

* `"microtask"` (default)
* `"raf"` (uses `requestAnimationFrame` when available)
* `"idle"` (uses `requestIdleCallback` when available)

If the chosen browser API doesn’t exist, the yield becomes effectively a **microtask** yield.

> Note
> This affects **bulk operations** in `cache.js` (e.g. `invalidateMany()`, `tag()`, `untag()`), where the module slices work to avoid long tasks.

## **4.2 Persistence compatibility (default cache vs adapters)**

There are **two persistence “tracks”** you should mentally separate:

### **Track A — Underlying cache persistence (✅ Confirmed)**

When the **default cache** is rebuilt, it creates an underlying cache instance via `create-cache.js`. That lower layer can persist internally (via the ReactiveMap persistence feature set).

Compatibility requirements depend on the persistence driver chosen internally:

* **LocalStorage persistence:** requires `localStorage`
* **IndexedDB persistence:** requires `indexedDB` (and some internal paths choose IDB preferentially)

### **Track B — Facade-level persistence adapter (✅ Confirmed)**

`cache.js` also lets you register a **PersistenceAdapter** used specifically by:

* `snapshot({ persistKey })` (best-effort save)
* `hydrate(payload, { persistKey })` (optional load if no payload)

This adapter can be anything (memory, filesystem bridge, custom IDB driver), but **you must register it explicitly** with:

* `registerPersistenceAdapter(adapter)`

> Tip
> If you need persistence to work in “non-standard” environments (embedded webviews, SSR-to-client bridges), Track B is the most portable approach because *you control the adapter*.

## **4.3 Cross-tab compatibility**

Cross-tab behavior comes from **multiple layers**, each with its own compatibility constraints:

### **A) Underlying write-sync (🟡 Optional)**

The underlying storage layer can sync **writes** across tabs using `BroadcastChannel` where supported.

* Requires: `BroadcastChannel`
* Without it: write-sync may not occur automatically

### **B) Facade cross-tab adapter (✅ Confirmed)**

`cache.js` supports a user-supplied `CrossTabAdapter`:

* `registerCrossTabAdapter(adapter)`
* Used to:

  * publish invalidations (`invalidate()` / `invalidateMany()`)
  * receive invalidations from other tabs (via `subscribe()` on the adapter)

This is the most compatible solution because you can implement it with:

* `BroadcastChannel`
* `localStorage` `storage` events
* `SharedWorker`
* a custom backend push channel

> Warning
> Cross-tab **invalidations** are only broadcast by `cache.js` if you register a cross-tab adapter. Enabling the boolean policy (`crossTab: true`) may enable write-sync lower in the stack, but invalidation propagation is adapter-driven at the facade level.

## **4.4 “Focus” / “Reconnect” stale nudging**

The underlying cache layer can respond to:

* focus / visibility changes
* `online` events

Compatibility constraints:

* Window-like environments (where `document` exists) work best.
* In SSR (Node), these listeners are not registered because `addEventListener` is typically not defined.
* In Worker contexts, you may have `addEventListener` but not `document`.

> Warning
> Some focus/visibility hooks rely on `document.visibilityState` inside event handlers. Those are intended for browser window contexts, not Web Workers.

---

# **5. SSR Behavior & Hydration Constraints**

## **5.1 What is SSR-safe (✅ Confirmed)**

In SSR / Node environments:

* Importing `cache.js` is typically safe.
* Creating cache instances is safe (browser-only features become inactive).
* `snapshot()` / `dehydrate` can run to produce a serializable snapshot.
* `hydrate(payload)` can run, but persistence loading from browser storage won’t exist server-side.

## **5.2 What is browser-only (🟡 Optional / best-effort)**

These are browser-only (or browser-best-effort) capabilities:

* IndexedDB persistence (`indexedDB`)
* cross-tab behavior (`BroadcastChannel`, etc.)
* focus / reconnect nudges (`document`, `online`)
* storage usage estimation (`navigator.storage.estimate()`)

## **5.3 Recommended SSR pattern**

**Server:** generate a cache snapshot *after* your SSR work.

```js
import { snapshot } from "./resources/assets/js/reactive/libs/cache.js";

export function renderPage() {
  // ... render SSR HTML ...
  const cacheSnap = snapshot(); // minimal serializable snapshot

  return `
    <!doctype html>
    <html>
      <head></head>
      <body>
        <div id="app">...</div>
        <script type="application/json" id="__CACHE__">${JSON.stringify(cacheSnap)}</script>
        <script type="module" src="/assets/client-entry.js"></script>
      </body>
    </html>
  `;
}
```

**Client:** hydrate early, before subscribing/rendering reactive UI.

```js
import { hydrate } from "/assets/js/reactive/libs/cache.js";

const el = document.getElementById("__CACHE__");
const snap = el ? JSON.parse(el.textContent || "null") : null;

await hydrate(snap);
```

> Tip
> If you want persistence-backed hydration (no inline JSON), register a persistence adapter and call `hydrate(null, { persistKey })`.

---

# **6. WordPress & Script-Tag Environments**

## **6.1 WordPress compatibility assumptions**

WordPress setups vary wildly, but the constraints typically look like this:

* Assets may be concatenated, deferred, or loaded out of order
* “Module” scripts might require explicit support in theme/plugin pipelines
* Some sites still target older browsers

### Recommended approach

* Serve `cache.js` as a real ESM module file.
* Use `<script type="module">` or bundle with your pipeline if needed.
* Avoid assuming IndexedDB/BroadcastChannel without feature testing.

```html
<script type="module">
  import * as Cache from "/wp-content/themes/mytheme/assets/cache.js";

  // Safe baseline in mixed environments
  Cache.configureScheduler({ mode: "microtask", sliceMs: 7 });
  Cache.configureDefaultCache({ ttl: 10_000, maxSize: 500 });

  // Use it
  Cache.set("wp:user", { id: 123, name: "Ada" });
</script>
```

> Note
> If WordPress is serving scripts with `type="text/javascript"` and no module support, you’ll need a bundler output that matches the site’s script loading strategy.

---

# **7. Web Worker / Service Worker Notes**

`cache.js` is **not explicitly worker-targeted**, but parts of it can run in worker-like contexts with caveats.

## **7.1 What can work**

* `createCache(opts)` (custom instance) is generally usable for in-memory caching.
* cooperative scheduler fallbacks will use microtasks.
* persistence may work if the worker environment supports `indexedDB` (varies by worker type).

## **7.2 What to avoid**

* The **default cache singleton** is configured for browser-window assumptions (focus/visibility nudges exist in the underlying layer).
* Any feature that expects `document` should be considered **window-only**.

### Worker-safe pattern: create an isolated cache instance

```js
import { createCache } from "./resources/assets/js/reactive/libs/cache.js";

const cache = createCache({
  ttl: 30_000,
  swr: 10_000,
  // Disable window-only nudges explicitly (supported by create-cache.js)
  staleOnFocus: false,
  staleOnReconnect: false,
});

cache.set("worker:foo", 123);
```

> Tip
> Worker usage is best when you treat the cache as **local-only** and avoid cross-tab assumptions.

---

# **8. Summary**

* `cache.js` is **ESM-first** and targets **ES2020+**.
* Core caching works in both **browser** and **SSR/Node**, with browser-only features becoming inactive or best-effort.
* Persistence and cross-tab behavior are **capability-driven**:

  * IndexedDB and BroadcastChannel unlock richer behavior
  * Adapter hooks (`registerPersistenceAdapter`, `registerCrossTabAdapter`) provide the most portable integration points
* For WordPress and mixed environments, prefer **microtask scheduling** and avoid assuming storage APIs without verification.

---

Reply: **“Begin Chapter 12”** to continue.

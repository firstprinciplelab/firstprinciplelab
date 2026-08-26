# **RawNode Reactive — `resource.js` Documentation**

## **CHAPTER 11 — Compatibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Supported Runtime Environments**

`resource.js` is written as a **native ES module** and is designed to run in **modern browsers** and **SSR-capable JavaScript runtimes** (Node-like environments), with feature guards where appropriate.

### **✅ Confirmed: Works in these environments**

| Environment                 |                   Works? | Notes                                                                                                                    |
| --------------------------- | -----------------------: | ------------------------------------------------------------------------------------------------------------------------ |
| Modern browsers (ESM)       |                        ✅ | Primary target. Uses `requestAnimationFrame`, `requestIdleCallback`, `AbortController`, `queueMicrotask` when available. |
| SSR / Node (ESM)            |               ✅ (mostly) | Core logic is SSR-safe due to environment guards + `try/catch` around DOM-only hooks.                                    |
| Legacy browsers without ESM |                        ❌ | No UMD build in this module; you’d need bundling/transpilation.                                                          |
| Web Workers                 | ✅ (core), ⚠️ (DOM hooks) | Fetching + caching can work; `revalidateOnFocus` needs DOM APIs (won’t attach).                                          |

> **Note**
> `resource()` depends on `effect-shim.js` (signals/effects) and `create-cache.js` (cache backend). Compatibility is therefore the *intersection* of these modules’ capabilities.

---

# **2. JavaScript Language & Platform Feature Requirements**

This module assumes a “modern JS” baseline.

### **✅ Confirmed: Required language features**

* ES modules (`import` / `export`)
* `Map`, `Set`, `WeakMap`
* `Promise`
* Arrow functions, `const`/`let`
* `Object.keys(...).sort()` (used by stable key generation)

### **✅ Confirmed: Required platform APIs**

* **`queueMicrotask`**
  Used to schedule internal event flushes and queue work (`queueMicrotask(flush)`).

> **Warning**
> Unlike some other modules in this repo, `resource.js` does **not** polyfill `queueMicrotask`. If you must support environments missing it, provide a polyfill.

#### **Minimal `queueMicrotask` polyfill**

```js
// Load this once (before importing resource.js) in older environments.
if (typeof globalThis.queueMicrotask !== "function") {
  globalThis.queueMicrotask = (cb) => Promise.resolve().then(cb);
}
```

---

# **3. Scheduling Compatibility**

`resource.js` uses a cooperative fan-out scheduler for:

* event handlers (`on("success")`, etc.)
* plugin hooks (`onResourceEvent`, etc.)
* user callbacks (`onSuccess`, `onError`, `onSettled`)

### **3.1 Schedule modes**

The module supports:

* `"microtask"` (default)
* `"raf"` (uses `requestAnimationFrame` when available)
* `"idle"` (uses `requestIdleCallback` when available)

### **✅ Confirmed: Fallback behavior**

If the requested scheduler API is missing:

* `"raf"` falls back to `"microtask"`
* `"idle"` falls back to `"microtask"`

Because `yieldOnce(mode)` returns:

* `requestAnimationFrame(...)` promise **only if** `requestAnimationFrame` exists
* `requestIdleCallback(...)` promise **only if** `requestIdleCallback` exists
* otherwise `Promise.resolve()` (microtask semantics)

### **Practical compatibility table**

| Feature                 | Requires                     | Behavior if missing                            |
| ----------------------- | ---------------------------- | ---------------------------------------------- |
| `schedule.mode: "raf"`  | `requestAnimationFrame`      | Falls back to microtasks                       |
| `schedule.mode: "idle"` | `requestIdleCallback`        | Falls back to microtasks                       |
| Slicing (`sliceMs`)     | `performance.now` (optional) | Uses `Date.now()` if `performance.now` missing |

> **Tip**
> Use `"raf"` when UI smoothness matters (e.g., many subscribers) and `"microtask"` when latency matters (fast propagation).

---

# **4. Networking & Abort Compatibility**

### **4.1 AbortController**

`resource.js` will use `AbortController` if available, and otherwise uses a stub controller:

```js
return typeof AbortController !== "undefined"
  ? new AbortController()
  : { abort() {}, signal: {} };
```

### **✅ Confirmed implications**

* If `AbortController` exists: in-flight requests can be aborted when superseded.
* If it does not exist: the module still functions, but **abort becomes a no-op**, and your fetcher will never receive a real abort signal.

> **Note**
> The `ResourceOptions.abortable` option exists in typedefs, but **is not used** in the current implementation.
> ✅ Confirmed: abort behavior is controlled by runtime availability of `AbortController`, not the option.

### **4.2 Fetcher expectations**

Your `fetcher(params, { signal })` should:

* accept an `AbortSignal`-like object
* ideally pass it to `fetch(..., { signal })` (browser) or your HTTP client (SSR)

Example:

```js
import { resource } from "./resource.js";

const userRes = resource(async (id, { signal }) => {
  const r = await fetch(`/api/users/${id}`, { signal });
  if (!r.ok) throw new Error("Request failed");
  return r.json();
});
```

---

# **5. DOM Event Hooks Compatibility**

These options attach browser event listeners:

* `revalidateOnFocus`
* `revalidateOnReconnect`

### **✅ Confirmed: SSR safety**

All listener attachment is wrapped in `try/catch`. In SSR where `addEventListener` or `document` is missing, it will simply no-op without crashing.

### **✅ Confirmed: Browser behavior**

If enabled:

* Focus/visibility events trigger `refresh({ reason: "focus" })`
* Online events trigger `refresh({ reason: "online" })`

> **Warning**
> The options typedef includes `revalidateOnVisibility`, but the implementation does **not** use it.
> ✅ Confirmed: only `revalidateOnFocus` and `revalidateOnReconnect` are implemented.

---

# **6. Cache Backend Compatibility**

`resource()` uses a cache instance:

* either `opts.cache` (preferred for app-level sharing)
* or an internally created cache via `createCache(...)`

### **✅ Confirmed: createCache usage**

When `resource()` creates a cache, it passes:

* TTL/SWR configuration
* max size (`gcMaxSize`, default 1000)
* schedule policy (`schedule.mode`, `schedule.sliceMs`)
* persistence hint (`persist`)
* persistence namespace (`persistKey` derived from `persist.keyPrefix`)

### **Persistence & cross-tab behavior**

Persistence and cross-tab behaviors are **delegated** to the cache stack (`create-cache.js` → `reactive-map.js`).

* ✅ Confirmed from `create-cache.js`: when persistence is enabled, it chooses a driver like:

  * `"idb"` if `BroadcastChannel` exists
  * otherwise `"localStorage"`
* ⚠️ Needs verification (external dependency): the exact semantics of the persistence driver and cross-tab syncing live in `reactive-map.js` (not part of this module file).

> **Tip**
> For best portability and predictable SSR behavior: **use an explicit shared cache** you create/configure at app startup, then pass it into every `resource()` via `opts.cache`.

---

# **7. SSR & Hydration Compatibility**

## **7.1 Using `initialData`**

### **✅ Confirmed**

`initialData` seeds the `data` signal immediately:

```js
const data = signal(opts.initialData !== undefined ? opts.initialData : undefined);
```

This makes SSR/hydration straightforward:

* server renders using known data
* client hydrates with the same data to avoid a “loading flash”

## **7.2 `dehydrate()` and `rehydrate()` helpers**

This module exports SSR helpers:

* `dehydrate(resOrList, opts?)`
* `rehydrate(cache, snap, opts?)`

### **Important limitations**

`resource()` does **not** expose its internal cache instance publicly.
As a result:

* ✅ Confirmed: `rehydrate(cache, snap)` is meaningful if **you have the app cache**.
* ⚠️ Needs careful reading: `dehydrate()` in this module is explicitly labeled “best-effort” and currently constructs a **new cache** just to call `serialize()`. That means it cannot automatically serialize the actual cache backing existing resources.

> **Best practice (recommended)**
>
> * Create your app cache yourself (`createCache(...)`)
> * Use `cache.serialize()` on the server
> * Use `rehydrate(cache, snap)` on the client
> * Pass the same cache into every `resource(..., { cache })`

Example hydration flow:

```js
// server
import { createCache } from "./create-cache.js";
const cache = createCache({ ttl: 10_000, swr: 5_000 });

// ...run resources, warm cache...
const snap = cache.serialize();

// embed snap into HTML
```

```js
// client
import { createCache } from "./create-cache.js";
import { rehydrate } from "./resource.js";

const cache = createCache({ ttl: 10_000, swr: 5_000 });
rehydrate(cache, window.__RESOURCE_SNAP__, { revalidateOnHydrate: true });
```

---

# **8. WordPress / RawNode Environment Constraints**

RawNode Reactive modules are typically used:

* as native ESM in the browser, or
* bundled into a build pipeline

### **✅ Confirmed constraints from this module’s design**

* **Path-correct ESM imports required**
  `resource.js` imports `./effect-shim.js` and `./create-cache.js` via relative specifiers.
* **Global namespace pollution is avoided**
  The module uses local shims and does not attach itself to `window`.

### **Recommended hardening for CMS/WordPress**

* Serve modules with correct MIME type (`text/javascript`)
* Ensure `type="module"` script tags (or bundler output)
* Use a unique persistence namespace if persistence is enabled:

  * `persist: { keyPrefix: "my-site" }`

---

# **9. Compatibility Gotchas & Defensive Notes**

### **Gotcha 1 — `queueMicrotask` is required**

If missing, internal scheduling will throw immediately.

✅ Fix: polyfill (see §2)

### **Gotcha 2 — Suspense requires a Suspense-capable consumer**

If `opts.suspense === true`, `get()` can throw:

* a Promise (while loading), or
* an Error (if status is `"error"`)

✅ Fix: only enable suspense when your rendering layer is designed to catch thrown Promises.

### **Gotcha 3 — Some options are declared but not implemented**

* `abortable` (declared) → not used
* `revalidateOnVisibility` (declared) → not used

✅ Fix: rely only on implemented flags (`revalidateOnFocus`, `revalidateOnReconnect`) and runtime behavior.

---

# **10. Summary**

`resource.js` is compatible with modern browsers and SSR runtimes, with a few key expectations:

* ✅ Modern JS runtime (ESM, `Map/Set/WeakMap`, Promises)
* ✅ `queueMicrotask` (required; polyfill if needed)
* ✅ Optional: `AbortController` for real request cancellation
* ✅ Optional: DOM APIs for focus/online revalidation hooks
* ⚠️ Persistence/cross-tab details are delegated to the cache backend (partially external)

With an **app-level shared cache** and consistent hydration strategy, `resource.js` fits cleanly into:

* RawNode SSR → hydrate → reactive updates
* SPA/SDSPA data fetching
* Standalone widgets embedded in CMS pages

---

Reply: **“Begin Chapter 12”** to continue.

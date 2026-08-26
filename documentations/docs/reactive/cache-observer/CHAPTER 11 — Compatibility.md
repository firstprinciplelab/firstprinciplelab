# **RawNode Reactive — cache-observer.js Documentation**

## **CHAPTER 11 — Compatibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Compatibility Goals (What This Module Tries to Guarantee)**

`cache-observer.js` is written to be:

* **Build-free and runtime-flexible** (ESM, no bundler required)
* **Mostly environment-agnostic** (browser-first, but guarded for Node/SSR)
* **Progressively enhanced**: advanced features activate only if the host runtime supports them:

  * Cross-tab syncing (`BroadcastChannel` / `storage` events)
  * Persistence (`localStorage`)
  * Cooperative scheduling (`requestIdleCallback`, `requestAnimationFrame`)
  * Fetch cancellation (`AbortController`)

> Note
> The observer is “compatibility aware” in the sense that it checks feature existence before using it, and many risky operations are wrapped in `try { ... } catch {}`.

---

# **2. Supported Runtime Environments**

## **2.1 Modern Browsers (Primary Target) — ✅ Confirmed**

This is the intended runtime. In modern browsers you get:

* Full observer API
* Optional `persist` (localStorage snapshot writes)
* Optional `crossTab` (BroadcastChannel or storage event fallback)
* Optional scheduling modes: `microtask` / `raf` / `idle`

**Best fit scenarios:**

* SPA / SDSPA navigation where cached responses must stay reactive
* Devtools overlays (metrics + hit/miss telemetry)
* Multi-tab invalidation (“log out in one tab → invalidate cache everywhere”)

---

## **2.2 Node.js / SSR (Supported With Constraints) — ✅ Confirmed**

The module is authored with `/* eslint-env browser, node */` and uses environment guards such as:

* `globalThis` detection
* `typeof localStorage !== "undefined"`
* `typeof BroadcastChannel === "function"`

So **importing** it in SSR is generally safe.

### Practical SSR rule

✅ **Safe pattern**: import on server, *instantiate on client only*.

```js
import { createCacheObserver } from "./libs/cache-observer.js";

export function setupCacheOnClient(cache) {
  if (typeof window === "undefined") return null; // SSR guard
  return createCacheObserver(cache, { debug: false });
}
```

> Warning
> Even though SSR import is safe, you should avoid enabling `persist` or `crossTab` during SSR unless you truly have compatible shims (and understand their behavior).

---

# **3. JavaScript Language Requirements (Baseline)**

## **3.1 ES2020+ features — ✅ Confirmed**

The module uses:

* `Map`, `Set`
* `async/await`
* async generators (via `helpers.timeSlice(async function*(){ ... })`)
* `globalThis`
* `Promise`
* arrow functions, spread, destructuring

**So:**

* ✅ Modern evergreen browsers are fine
* ✅ Modern Node is fine
* ❌ Legacy browsers without ES modules / async functions are not supported without transpilation

---

# **4. Platform Feature Matrix**

This section is the “truth table” of what the module expects and how it degrades.

| Feature / API                        |       Required? | Used For                                      | Fallback / Degradation                                                          |
| ------------------------------------ | --------------: | --------------------------------------------- | ------------------------------------------------------------------------------- |
| ES Modules                           |               ✅ | Importing the module                          | None (module is ESM)                                                            |
| `Map` / `Set`                        |               ✅ | Key signals, tags, queues, in-flight tracking | None                                                                            |
| `globalThis`                         | ✅ (practically) | Global detection for optional APIs            | Falls back to `window`, else `{}`                                               |
| `requestAnimationFrame`              |               ❌ | `schedule: "raf"` yielding                    | If missing → behaves like microtask yield                                       |
| `requestIdleCallback`                |               ❌ | `schedule: "idle"` yielding                   | If missing → behaves like microtask yield                                       |
| `BroadcastChannel`                   |               ❌ | `crossTab` messaging                          | If missing → may use `storage` event if available                               |
| `localStorage`                       |               ❌ | `persist` writes and cross-tab fallback       | If missing/blocked → feature becomes no-op (errors reported via `error` events) |
| `window.addEventListener("storage")` |               ❌ | cross-tab fallback in browsers                | If missing → no cross-tab fallback                                              |
| `AbortController`                    |               ❌ | fetch cancellation wiring for `revalidate()`  | If missing → fetcher receives `undefined` signal                                |

---

# **5. Cache Implementation Compatibility**

## **5.1 Minimum cache contract — ✅ Confirmed**

`createCacheObserver(cache)` **throws** unless the cache provides:

* `cache.get(key)`
* `cache.set(key, value, ttl?, swr?)`

If either is missing, you will get:

```txt
[cache-observer] cache with get/set required
```

---

## **5.2 Optional cache APIs (feature unlocks) — ✅ Confirmed**

The observer will use these **if present**:

| Optional method             | What it unlocks                                            |
| --------------------------- | ---------------------------------------------------------- |
| `cache.del(key)`            | Clean eviction path (else fallback to `cache._raw.delete`) |
| `cache.has(key)`            | Accurate `set` vs `update` classification                  |
| `cache.clear()`             | Efficient clear (else fallback to `cache._raw.clear`)      |
| `cache.invalidate(matcher)` | Delegates invalidation logic to the cache if provided      |
| `cache.info(key)`           | TTL-aware “expire” detection on `get()` misses             |

> Note
> If `cache.info(key)` exists, the observer may emit `expire` events when it detects `ttl > 0 && age >= ttl` during a `get()` that returns `null/undefined`.

---

## **5.3 `_raw` compatibility (advanced behaviors) — ✅ Confirmed**

The module treats `cache._raw` as an optional “backdoor” to enumerate keys and persist.

### Key enumeration

For initial scanning and invalidation targeting, it prefers:

* `Array.from(cache._raw.keys())` if `_raw.keys` exists
* otherwise: `Array.from(seenKeys)` (keys observed via `set()`)

### Persistence hard requirement

✅ `persist` only works if:

* `cache._raw instanceof Map`
* AND `localStorage` exists

Otherwise persistence is silently skipped.

---

# **6. Cross-Tab Compatibility Details**

## **6.1 BroadcastChannel mode — ✅ Confirmed**

If enabled:

```js
createCacheObserver(cache, {
  crossTab: { channel: "rnr-cache" }
});
```

and the runtime supports `BroadcastChannel`, the observer will:

* publish `{ scope:"rnr-cache", from:<instanceId>, kind, matcher }`
* ignore its **own** messages (`msg.from === INSTANCE_ID`)
* react to:

  * `kind: "invalidate"` → `cache.invalidate(matcher)`
  * `kind: "revalidate"` → `revalidate(matcher)` (best-effort, errors swallowed)

> Tip
> Use BroadcastChannel when available. It’s the cleanest option, and it supports “revalidate” broadcasts (not just invalidation).

---

## **6.2 localStorage “storage event” fallback — 🧪 Optional (with behavior differences)**

If BroadcastChannel is unavailable but `localStorage` exists, the observer tries:

* `window.addEventListener("storage", ...)`
* broadcasts by writing to `localStorage["__rnr_cache_msg"]`

### Important behavioral difference — ✅ Confirmed

In the storage-event fallback handler, the code **does not check** `kind`.
After parsing, it calls:

* `cache.invalidate(m.matcher)` unconditionally.

That means:

* A broadcast `"invalidate"` → invalidates as expected
* A broadcast `"revalidate"` → **also becomes invalidation** in other tabs (not revalidation)

> Warning
> If you rely on cross-tab “revalidate” semantics, you must ensure BroadcastChannel is available, because the localStorage fallback effectively behaves as “invalidate-only.”

---

# **7. Signal System Compatibility (effect-shim integration)**

The module depends on `effect-shim.js` for:

* `signal()` storage
* `effect()` subscriptions for selectors
* a cooperative scheduling culture aligned with `helpers.js`

## **7.1 `watch()` requires `signal.subscribe()` — ⚠️ Needs verification**

In `cache-observer.js`, `watch()` does this:

```js
const off = s.subscribe((v) => { ... });
```

However, in the provided `effect-shim.js` / `reactivity.js` implementation:

* `signal()` returns a callable ref with `.set(...)`
* **but does not define** `.subscribe(...)`

So:

* ✅ Confirmed: `watch()` *expects* `.subscribe`
* ⚠️ Needs verification: whether your production build patches signals to add `.subscribe`
* ✅ Confirmed outcome if not patched: calling `watch()` will throw `TypeError: s.subscribe is not a function`

### Compatibility-safe alternatives (no subscribe required)

If your signals do not implement `.subscribe`, you can still achieve “watch-like” behavior using **events** or **selectors**:

#### Option A: use `on("set"/"update"/"evict")`

```js
const obs = createCacheObserver(cache);

const off = obs.on("update", ({ key, value, prev }) => {
  if (key === "user:42") {
    console.log("changed:", prev, "→", value);
  }
});
```

#### Option B: use `select()` and an effect

```js
import { effect } from "./libs/effect-shim.js";

const obs = createCacheObserver(cache);

const userSig = obs.select(get => get("user:42"), ["user:42"]);

effect(() => {
  console.log("user:42 =", userSig());
});
```

> Tip
> If you want to keep `watch()` usable without modifying the module, you can add a tiny adapter layer in your app that provides `.subscribe` on the signals you hand into the cache. (That’s an application-level compatibility shim, not an observer feature.)

---

# **8. RawNode / WordPress / Embedded Environments**

## **8.1 WordPress / CMS embeds — ✅ Confirmed constraints**

In embedded contexts you may encounter:

* `localStorage` blocked by privacy settings, sandboxing, or “storage disabled”
* iframes with restricted storage access
* multiple scripts competing for main-thread time

The observer handles most of these gracefully because:

* storage operations are in `try/catch`
* persistence and broadcasting are opt-in

**Best practice:**

* default `persist: false`
* default `crossTab: false`
* enable them only when the environment is known to support them

---

# **9. Summary (Compatibility Checklist)**

✅ You can rely on:

* Browser-first behavior with guards for missing APIs
* Cooperative scheduling fallback (microtask if raf/idle missing)
* `persist` and `crossTab` being safe to *enable* (they won’t hard-crash if unavailable; they fail softly)

⚠️ You must verify:

* Whether your `signal()` implementation provides `.subscribe()`
  (required for `watch()` as currently written)

🧪 Optional features with real environment dependencies:

* `crossTab` (BroadcastChannel preferred; localStorage fallback invalidates-only)
* `persist` (requires `cache._raw instanceof Map` and working localStorage)
* `revalidate` (requires `fetcher`, and uses AbortController when available)

---

Reply: **“Begin Chapter 12”** to continue.

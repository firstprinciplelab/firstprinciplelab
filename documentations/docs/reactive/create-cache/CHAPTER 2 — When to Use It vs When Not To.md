# **RawNode Reactive — create-cache.js Documentation**

## **CHAPTER 2 — When to Use It vs When Not To**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. The Decision in One Minute**

`createCache()` is the “batteries-included” cache layer for RawNode Reactive: it wraps a `createReactiveMap()` with higher-level behavior like **SWR**, **persistence**, **cross-tab**, **plugins**, **dedupe**, **resource wrappers**, and **offline-safe optimistic mutation**.  

Use it when you want a **single, app-level cache** that multiple parts of your UI can consume reactively, especially when those reads come from network or expensive computations.

Avoid it when you only need **local ephemeral state**, or when your data and keying requirements conflict with how this cache is designed (notably: hashing / persistence / large values).

---

# **2. When `createCache()` Is the Right Tool**

## **2.1 You want SWR-style “stale while revalidate” behavior**

`createCache()` is designed to support TTL + SWR at the cache layer (and it wires those values into the underlying reactive map).  

It also adds “SWR-friendly nudges” by invalidating everything on focus/visibility regain and/or reconnect (configurable), so fetchers can revalidate after the user returns to the tab or regains network. 

**Use it when:**

* You’re building an SPA where data should refresh when users come back.
* You want cached results quickly, but you also want background refresh.

**Don’t use it when:**

* You need strict “never serve stale data” semantics at the UI layer (you can still build that on top, but SWR-friendly defaults may not match your expectations).

---

## **2.2 You need deduplication of near-simultaneous fetches**

The cache includes a built-in dedupe window (`dedupeInterval`, default `200ms`) so that repeated prefetch/revalidate calls for the same key can share a single in-flight promise.  

**Use it when:**

* Multiple components mount at once and request the same key.
* You have route transitions that trigger the same prefetch more than once.

**Don’t use it when:**

* You need dedupe keyed by something other than the cache key hash (in that case, you’ll likely provide your own fetch orchestration above the cache).

---

## **2.3 You need persistence and/or cross-tab cache behavior**

`createCache()` can enable persistence and cross-tab sync by configuring the underlying `createReactiveMap()` with:

* `persist` (and a `persistKey` namespace), and
* `crossTab` broadcast (opt-in). 

This is a strong fit when you want:

* “warm cache” after reloads (best-effort persistence),
* multiple tabs to stay loosely consistent.

**Important environment note:** the persistence driver is chosen as `"idb"` when `BroadcastChannel` exists, otherwise `"localStorage"`. 
That means environments that have `BroadcastChannel` but *don’t* have IndexedDB will effectively get “no-op” persistence, because the underlying driver won’t be able to write. (Common in some non-browser runtimes.)

**Use it when:**

* UX benefits from reload persistence (feeds, profile, settings-like cached data).
* Users commonly open multiple tabs.

**Don’t use it when:**

* Your cached values include sensitive secrets or regulated data (because persistence stores data client-side).
* You need strong transactional guarantees across tabs (this is designed for cache coherence, not distributed transactions).

---

## **2.4 You want offline-safe optimistic mutation**

`createCache()` supports optimistic updates via `mutate()` and (optionally) will enqueue a side-effect into an offline queue when configured, while still applying optimistic changes immediately.   

When offline queueing is enabled:

* it creates an offline queue with a namespace derived from `persistKey`, and
* uses IndexedDB storage **only if** `persist` is enabled; otherwise it uses memory storage (so it won’t survive a reload). 

**Use it when:**

* Users need “instant UI response” for edits (optimistic UI).
* You want a retry path when offline/backpressure occurs.

**Don’t use it when:**

* Mutations must never be applied optimistically (e.g., strict financial/ledger UI requiring server-confirmed state before display).

---

## **2.5 You want observability hooks and developer tooling friendliness**

This module includes:

* reactive stats counters (hits, misses, evictions, inflight, bytes, etc.), and
* a tiny plugin bus that can react to lifecycle events (`onInit`, `onHit`, `onMiss`, `onEvict`, `onFetchStart`, `onFetchEnd`, `onError`, etc.).   

This is ideal if you want:

* in-app debug overlays,
* logging and metrics,
* centralized error reporting.

---

## **2.6 You need “soft memory budget” eviction (not just item count)**

Besides LRU capacity (`maxSize`), `createCache()` tracks approximate value sizes and can evict oldest entries when a soft byte budget is exceeded (`maxBytes`).   

The byte estimation is intentionally “safe” and uses string length / `byteLength` / JSON length as a fallback. 

**Use it when:**

* You need a rough protection against unbounded memory growth.

**Don’t use it when:**

* You need accurate memory accounting (this is an estimate).
* Your values are huge and frequently updated (JSON-based estimation can become costly). 

---

# **3. When You Should Not Use `createCache()`**

## **3.1 Your state is purely local and short-lived**

If state does not need:

* persistence,
* TTL/SWR,
* cross-component sharing,
* or cache invalidation,

…then a simple `signal()`/`computed()` is usually the better tool than a cache abstraction. (This module is explicitly a cache factory built around reactive signals and a reactive map.)  

---

## **3.2 You cannot store this data client-side (security/compliance)**

If you enable `persist`, cached values can be written to browser storage under the configured namespace. 

Avoid storing:

* auth tokens,
* secret keys,
* raw PII you aren’t comfortable persisting locally,
* regulated data that should never land in IndexedDB/localStorage.

(We’ll cover hardening patterns later in the Security chapter—but the “when not to use” decision starts here.)

---

## **3.3 Your key identity requirements don’t match hashed caching**

### **The critical design fact**

The underlying map is fundamentally **hash-addressed**: it uses `hash(key) -> string` as the primary identity mechanism. `createCache()` supplies a default `hash` that uses a stable stringification for arrays/objects.  

That is *great* when you want **structural keys** like:

* `["user", 123]`
* `{ type: "user", id: 123 }`

…but it is *not* great when you want object identity to matter.

### **If you need identity-based keys**

Consider using `createReactiveMap()` directly with its default identity-oriented hashing (it uses a `WeakMap`-based object id approach). 

Or, keep `createCache()` but provide a custom `hash()` that matches your key identity rules.

---

## **3.4 Your values are huge, frequently rewritten, or not JSON-safe**

Because size estimation may call `JSON.stringify()` for unknown objects, high-frequency updates of large objects can be expensive. 

Also, persistence/serialization relies on JSON snapshotting via the underlying reactive map’s JSON export/import, so non-serializable values (functions, DOM nodes, cyclic structures that can’t stringify, etc.) are poor fits when you plan to persist/hydrate. 

---

# **4. Choosing Between `createCache()` and `createReactiveMap()`**

## **4.1 Use `createCache()` if you want a single façade that already includes**

* policy normalization (legacy option aliases included),
* deduped prefetch,
* mutate with offline-queue integration,
* plugins + reactive stats,
* serialize/hydrate helpers.    

## **4.2 Use `createReactiveMap()` if you want**

* the lower-level reactive map primitives (TTL/SWR/LRU/persist/cross-tab/metrics) without the higher-level cache façade and opinions. 

A good rule:

* **App data layer** → `createCache()`
* **Internal primitive / building block** → `createReactiveMap()`

---

# **5. Keying Strategy: Practical Guidance**

## **5.1 Recommended key styles**

**Best default:** string keys or “tuple keys” (arrays of primitives)

Examples:

* `"user:123"`
* `["user", 123]`
* `["search", query, page]`

This aligns well with the default `hash()` behavior. 

## **5.2 Be cautious with object keys**

If you use object keys, the default hashing will tend to treat two separately-created objects with the same shape as “the same key” (because it hashes structurally). 

If that’s not what you want, provide a custom `hash()` (or drop down to `createReactiveMap()` which has identity-hashing by default). 

---

# **6. Quick Checklist**

If you answer **“yes”** to 2+ of these, `createCache()` is usually the right call:

* ✅ Do multiple parts of the UI need the same cached data? 
* ✅ Do you want TTL/SWR behavior and “refresh on focus/reconnect”?  
* ✅ Do you want built-in deduplication for fetch bursts? 
* ✅ Do you need persistence and/or cross-tab cache sync? 
* ✅ Do you want optimistic updates and optional offline retry?  
* ✅ Do you want cache stats + plugin hooks for instrumentation?  

If you answer **“no”** to most of them, you’ll likely be happier with plain signals/computed or the lower-level `createReactiveMap()`.

---

**Reply: “Begin Chapter 3” to continue.**

# **RawNode Reactive — `resources/assets/js/reactive/libs/cache.js` Documentation**

## **CHAPTER 12 — FAQ**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. FAQ Index**

This chapter answers the most common “how do I…?” and “why does it…?” questions about **RawNode Reactive Cache** (`cache.js`) — specifically the **default cache facade**, its **policy layer**, **plugins**, **namespacing**, **SSR snapshotting**, and **persistence / cross-tab** integration.

**Questions covered:**

1. Default cache vs independent cache instances
2. Are object/array keys supported? (and when they’re *not* safe)
3. What’s the difference between `ttl` and `swr`?
4. Why does `invalidate()` sometimes “do nothing”?
5. Does `get()` touch LRU? How do I read without touching recency?
6. How do tags work — and why does tagging reset TTL?
7. What’s the difference between `snapshot()/hydrate()` vs persistence adapters vs `storage.js` exports?
8. How do I sync writes/invalidations across tabs?
9. How does `subscribe()` work (selector vs pattern), and why might it not fire?
10. What exactly do plugins receive, and when do they run?

---

# **2. Frequently Asked Questions (Direct Answers)**

## **2.1. “Should I use the default cache, or create my own cache instance?”**

✅ **Confirmed**

Use the **default cache facade** (`get/set/prefetch/invalidate/...` exports from `cache.js`) when:

* You want **one shared cache** for the whole app
* You want **policy merging** (global + namespace + per-call)
* You want built-in **plugins**, **event bus**, **bulk ops scheduling**, and **namespaces**

Use **independent caches** (`createCache(opts)`) when:

* You need multiple isolated caches with different persistence keys/capacities
* You’re writing a subsystem/library that should not share global state
* You want to fully control `create-cache.js` options directly

**Default cache (recommended):**

```js
import {
  getDefaultCache,
  prefetch,
  get,
  set,
  invalidate,
  configureDefaultCache
} from "./cache.js";

configureDefaultCache({ ttl: 30_000, swr: true });

await prefetch("user:42", () => fetch("/api/user/42").then(r => r.json()));
console.log(get("user:42"));

set("session", { loggedIn: true });
invalidate("user:42");
```

**Independent cache instance:**

```js
import { createCache } from "./cache.js";

const cacheA = createCache({ ttl: 10_000, maxSize: 200 });
const cacheB = createCache({ ttl: 0, maxSize: 5000 });

cacheA.set("k", 1);
cacheB.set("k", 2);
```

> Note
> The `cache.js` file is intentionally a *thin facade* over the deeper engine in `create-cache.js`. The default cache adds policy, plugins, namespacing helpers, event bus, and cooperative bulk ops.

---

## **2.2. “Can I use objects or arrays as cache keys?”**

✅ **Confirmed** (with a critical caveat)

### Default cache: **Yes**

The default cache delegates to `create-cache.js`, which supports non-primitive keys via hashing (including cycle-tolerant stable stringify in that layer).

```js
import { getDefaultCache } from "./cache.js";

const cache = getDefaultCache();

const key = { type: "user", id: 42 };
cache.set(key, "hello");

// Works because underlying cache can hash objects
console.log(cache.get(key));
```

### Namespaced facade: **Strongly prefer primitives**

When you use `withNamespace(ns)`, keys are normalized into **strings** via a **minimal stable stringifier** in `cache.js` that is explicitly “no cycles”.

That means:

* Cyclic objects can break (stack overflow / infinite recursion risk)
* Type collisions are easier (because the stringifier is “minimal”)
* Two distinct objects can become the same string if their stable output matches

**Recommended safe pattern for namespaced keys:**

```js
import { withNamespace } from "./cache.js";

const users = withNamespace("users");

// ✅ safest
users.set("42", { id: 42 });

// ✅ also safe
users.set("user:42", { id: 42 });

// ⚠️ avoid if key might be cyclic or ambiguous
users.set({ id: 42 }, { id: 42 });
```

> Warning
> If you *need* rich object keys inside a namespace, pre-hash them yourself into a stable string (for example, `users.set(stableId(obj), value)`), instead of passing raw objects.

---

## **2.3. “What’s the difference between `ttl` and `swr`? What does `swr: true` mean?”**

✅ **Confirmed**

* **`ttl`** (time-to-live) controls how long an entry is considered **fresh**.
* **`swr`** (stale-while-revalidate) controls a window where stale data may still be served **while background revalidation happens** (when a fetcher is bound).

In the `cache.js` policy layer:

* `swr: true` is converted to **`ttl / 2`** (only if `ttl > 0`)
* `swr: false` becomes `0`

**Example:**

```js
import { configureDefaultCache, getDefaultCache } from "./cache.js";

configureDefaultCache({
  ttl: 60_000,
  swr: true, // => 30_000 (ttl/2)
});

const cache = getDefaultCache();
```

> Tip
> If you want strict caching (no stale reads), set `swr: 0`.
> If you want “instant responses but always refresh soon”, set `ttl` + `swr`.

---

## **2.4. “Why does `invalidate()` sometimes look like it does nothing?”**

✅ **Confirmed** (behavior depends on what you pass)

`invalidate(arg)` delegates directly to the underlying cache’s invalidation logic.

It works when `arg` is one of:

* **An exact key** that exists in cache
* **A tag name string** (tags are indexed by string)
* **A predicate function** `(key) => boolean`

If you pass an object, number, or structure that the underlying invalidator does not interpret as:

* an existing key, or
* a string tag, or
* a predicate function,

…it can legitimately return `0`.

**Reliable patterns:**

```js
import { invalidate } from "./cache.js";

// exact key
invalidate("user:42");

// tag invalidation
invalidate("tag:users");

// predicate invalidation
invalidate((k) => String(k).startsWith("user:"));
```

> Note
> `invalidate()` is not “delete”. It’s a *revalidation nudge* in SWR systems. If you want “hard removal”, you typically implement that as a `set(key, undefined)` convention or use lower-level APIs on the underlying cache instance (if available in your version).

---

## **2.5. “Does `get()` touch LRU? How do I read without affecting recency?”**

✅ **Confirmed**

* The facade `get(key)` calls the underlying `c.get(key)` which is designed as an **LRU touch** path (fast O(1) read + recency bump in the reactive-map layer).
* Some internal code paths (like `tag()` / `untag()`) use `c.peek(key)` **if present** to avoid LRU touch — otherwise they fall back to `c.get()`.

So if you want a non-touch read:

```js
import { getDefaultCache } from "./cache.js";

const c = getDefaultCache();

// LRU touch:
c.get("user:42");

// No LRU touch (if supported by your cache instance):
if (typeof c.peek === "function") {
  c.peek("user:42");
}
```

> Tip
> If you’re building analytics, devtools, or background scanners, prefer `peek()` (when available) to avoid biasing LRU eviction.

---

## **2.6. “Why does adding/removing tags reset TTL?”**

✅ **Confirmed** (documented as a caveat in the code)

In `cache.js`, both `tag()` and `untag()` are implemented by:

1. reading the current value (`peek` if possible, else `get`)
2. calling `set(key, value, { tags: [...] })`

Because `set()` is a write, it **re-applies TTL** and effectively **resets freshness timers**.

**Example (what happens):**

```js
import { set, tag } from "./cache.js";

set("post:1", { id: 1, title: "Hello" });
// ... time passes ...

// This writes the same value back with tags, resetting TTL.
await tag("post:1", ["posts"]);
```

> Warning
> If your correctness depends on “original TTL age”, do not use `tag()`/`untag()` as currently implemented. Instead:
>
> * apply tags at the time you first `set()`, or
> * store “createdAt/refreshedAt” inside the value/meta yourself.

---

## **2.7. “How do `snapshot()/hydrate()` relate to persistence and SSR?”**

✅ **Confirmed**

There are **three related but distinct concepts** in this stack:

### A) `snapshot()` / `hydrate()` (default cache)

This is for **SSR dehydration** and **browser hydration** of the **default cache instance**.

* `snapshot(opts)` returns a serializable snapshot
* `dehydrate` is an alias of `snapshot`
* `hydrate(payload, opts)` restores the snapshot

```js
import { snapshot, hydrate } from "./cache.js";

// SSR: embed snapshot into HTML
const snap = snapshot();

// Browser: restore
await hydrate(snap);
```

### B) Persistence adapter in `cache.js` (`registerPersistenceAdapter`)

This is **optional** and only used by the facade for:

* `snapshot({ persistKey })` → `adapter.save(persistKey, snap)` (best-effort)
* `hydrate(null, { persistKey })` → `adapter.load(persistKey)` (best-effort)

This does **not** replace the internal persistence inside `create-cache.js`. It’s an **additive** bridge for “store a snapshot somewhere”.

### C) `storage.js` exports (IndexedDB tooling)

`cache.js` re-exports advanced IDB tooling (for back-compat and power users), including:

* `idbPersistence(...)`
* maintenance helpers like `compactIDB`, `sweepExpired`, snapshot export/import, etc.

> Tip
> Use `snapshot()/hydrate()` for **SSR and hydration**.
> Use `persist` policy (or `createCache({ persist: true })`) for **automatic local persistence**.
> Use a persistence adapter only if you want to store **a snapshot** somewhere custom (custom IDB schema, server sync, etc.).

---

## **2.8. “How do I sync cache across tabs?”**

✅ **Confirmed** (with an important split)

There are two different “cross-tab” layers:

### A) Cross-tab *writes* (set/delete/clear/expire)

This is controlled by `broadcast` / `crossTab` policy and is handled by the underlying storage/map layers.

```js
import { configureDefaultCache } from "./cache.js";

configureDefaultCache({
  broadcast: true, // maps to crossTab policy
  persist: true,   // recommended if you want durable + synced
});
```

### B) Cross-tab *invalidations* (invalidate/revalidate nudges)

The `cache.js` facade only broadcasts invalidations **if** you register a cross-tab adapter:

```js
import { registerCrossTabAdapter, invalidate } from "./cache.js";

registerCrossTabAdapter({
  publish(msg) { /* your BroadcastChannel/localStorage/etc */ },
  subscribe(fn) {
    /* return unsubscribe */
    return () => {};
  },
});

invalidate("user:42");
```

> Warning
> If you enable `broadcast: true` but do not register a cross-tab adapter, you should assume:
>
> * **writes** may sync (set/delete/clear/expire)
> * **invalidate()** does **not** necessarily sync as a “nudge” event in the facade

---

## **2.9. “How does `subscribe()` work? What’s the difference between selector subscriptions and pattern subscriptions?”**

✅ **Confirmed**

`subscribe(target, cb, opts)` has two modes:

### A) Selector subscription (derived value)

If `target` is a function and `_observer` exists, the facade treats it as:

* `target(get) => derivedValue`
* and calls `cb(derivedValue)` on changes

```js
import { subscribe, get } from "./cache.js";

const stop = subscribe(
  (get) => {
    const a = get("a") || 0;
    const b = get("b") || 0;
    return a + b;
  },
  (sum) => console.log("sum =", sum),
  { structural: true } // optional: stable stringify equality in observer
);

// later
stop();
```

### B) Pattern / exact key subscription (delegated)

If the underlying cache instance has `.subscribe`, the facade delegates:

```js
import { subscribe } from "./cache.js";

const stop = subscribe("user:*", (ev) => {
  // shape depends on underlying cache.subscribe
  console.log(ev);
});

stop();
```

> Note
> If the observer could not be created (or failed at runtime), selector subscriptions may silently not wire up and fall back to delegation/no-op behavior. That’s intentional “best-effort” behavior to keep hot paths safe.

---

## **2.10. “What do cache plugins receive? When do hooks run?”**

✅ **Confirmed**

You register plugins against the **default cache** via:

* `useCachePlugin(plugin)` → returns disposer

Supported plugin hook names (as implemented by `cache.js`):

* `onInit(ctx)`
* `onRead(ctx)`
* `onWrite(ctx)`
* `onFetchStart(ctx)`
* `onFetchEnd(ctx)`
* `onInvalidate(ctx)`
* `onPersist(ctx)`
* `onHydrate(ctx)`
* `onSync(ctx)`
* `onError(error, ctx)`

**Minimal plugin example:**

```js
import { useCachePlugin, prefetch, set } from "./cache.js";

const dispose = useCachePlugin({
  onFetchStart({ key }) { console.log("[cache] fetch start:", key); },
  onFetchEnd({ key, ok }) { console.log("[cache] fetch end:", key, ok); },
  onWrite({ key }) { console.log("[cache] write:", key); },
  onInvalidate({ matcher, count }) { console.log("[cache] invalidate:", matcher, count); },
  onError(err, ctx) { console.warn("[cache] error:", ctx, err); },
});

set("x", 1);
await prefetch("y", () => Promise.resolve(123));

dispose();
```

> Tip
> Plugins are mapped into the underlying cache engine via a compatibility shim (`pluginToInternal`). That means some hooks are “best-effort mapped”:
>
> * external `onRead` → internal `onHit`/`onMiss`
> * external `onWrite` → internal `onSet`/`onUpdate`
> * external `onInvalidate` → internal `onEvict` (best-effort mapping)

---

# **3. Quick Troubleshooting Mini-Matrix (FAQ Edition)**

| Symptom                                        | Likely Cause                                                 | Fix                                                                                                                                       |
| ---------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `subscribe(selector, cb)` never fires          | Observer failed to initialize or selector has no stable deps | Use `subscribe(pattern, cb)` as fallback, or ensure default cache is created and observer is enabled via `configureScheduler(...)`/policy |
| Cross-tab invalidation doesn’t propagate       | `broadcast: true` syncs writes, not invalidations            | Register a cross-tab adapter with `registerCrossTabAdapter(...)`                                                                          |
| Tagging changes eviction behavior unexpectedly | Tagging rewrites entries (TTL reset + LRU bump)              | Tag during initial `set(...)`, not later                                                                                                  |
| `invalidateMany({ predicate })` is slow        | Predicate invalidation can require scanning underlying store | Prefer keys/tags lists; tune `configureScheduler({ maxOpsPerTick })`                                                                      |
| Keys collide in namespaces                     | Namespace facade stringifies non-primitives                  | Use primitive keys or pre-hash yourself                                                                                                   |

---

# **4. Chapter Summary**

In practice:

* Use the **default cache facade** for app-wide caching, SSR hydration, and ergonomic policy merging.
* Use **independent caches** only when you truly need isolation.
* Prefer **primitive keys**, especially in namespaces.
* Treat `tag()` / `untag()` as **write operations** (TTL reset caveat).
* Separate your mental model of:

  * **writes syncing across tabs** vs
  * **invalidations nudging revalidation across tabs**.

---

Reply: **“Begin Chapter 13”** to continue.

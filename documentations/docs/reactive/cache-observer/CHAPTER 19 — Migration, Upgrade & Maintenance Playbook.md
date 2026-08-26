# **RawNode Reactive — `resources/assets/js/reactive/libs/cache-observer.js` Documentation**

## **CHAPTER 19 — Migration, Upgrade & Maintenance Playbook**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **19.1 Purpose of This Chapter**

This chapter explains how to safely introduce `cache-observer.js` into an existing RawNode Reactive application, upgrade older cache integrations, and maintain the module over time.

It focuses on practical migration concerns:

* adopting Cache Observer without breaking existing cache behavior
* avoiding double instrumentation
* migrating from manual event emitters to observer events
* migrating from direct cache reads to reactive observation
* safely introducing SWR-style `revalidate()`
* safely enabling cross-tab coordination
* maintaining future patches without changing the public API unexpectedly

This chapter does **not** add new public APIs. It uses only the confirmed surface:

```js
createCacheObserver(cache, opts)
createObserverBus()

observer.on(...)
observer.observe(...)
observer.select(...)
observer.watch(...)
observer.misses(...)
observer.metrics(...)
observer.flush(...)
observer.pause()
observer.resume()
observer.invalidate(...)
observer.revalidate(...)
observer.use(...)
observer.bus
```

---

# **19.2 Migration Principle: Wrap Once, Then Share**

The most important rule is:

> Create **one observer per cache instance**, then share that observer.

Because the module instruments the cache in-place, repeated calls to `createCacheObserver(cache)` on the same object can stack wrappers.

## Recommended migration shape

```js
// cache-runtime.js
import { createCacheObserver } from "./libs/cache-observer.js";
import { cache } from "./cache.js";

export const observer = createCacheObserver(cache, {
  schedule: "raf",
  budgetMs: 8,
  emitHits: false,
});
```

Then use it everywhere:

```js
import { cache } from "./cache.js";
import { observer } from "./cache-runtime.js";

const profile = observer.observe("profile");

cache.set("profile", { name: "Ada" });
```

## Avoid this

```js
// Avoid repeated wrapping
export function getObserver() {
  return createCacheObserver(cache);
}
```

This creates a new observer every time and can cause:

* duplicated events
* stacked cache wrappers
* confusing metrics
* extra pattern observers
* extra cross-tab listeners

---

# **19.3 Migration Phase 1 — Verify the Cache Contract**

Before integrating Cache Observer, confirm that your cache has the required minimum methods.

## Required

```js
cache.get(key)
cache.set(key, value, ttl?, swr?)
```

If either is missing, the observer throws:

```txt
[cache-observer] cache with get/set required
```

## Strongly recommended

```js
cache.has(key)
cache.del(key)
cache.clear()
cache.invalidate(matcher)
cache.info(key)
cache._raw
```

### Migration checklist

| Cache capability |   Required? | Why it matters                                               |
| ---------------- | ----------: | ------------------------------------------------------------ |
| `get()`          |           ✅ | Required for reads and signal initialization                 |
| `set()`          |           ✅ | Required for writes and signal/event updates                 |
| `has()`          | Recommended | Improves `set` vs `update` classification                    |
| `del()`          | Recommended | Enables proper eviction behavior                             |
| `clear()`        | Recommended | Enables full observer reset behavior                         |
| `invalidate()`   | Recommended | Lets your cache own bulk invalidation semantics              |
| `info()`         |    Optional | Enables TTL-aware `expire` events and metadata for `fetcher` |
| `_raw`           |    Optional | Enables key scanning, metrics size, persistence snapshots    |

---

# **19.4 Migration Phase 2 — Start with Observability Only**

The safest first migration is to attach the observer with low-risk settings:

```js
const observer = createCacheObserver(cache, {
  schedule: "raf",
  budgetMs: 8,
  emitHits: false,
  persist: false,
  crossTab: false,
  fetcher: null,
});
```

Then add diagnostic listeners:

```js
const offError = observer.on("error", (payload) => {
  console.warn("[cache error]", payload);
});

const offInvalidate = observer.on("invalidate", ({ matcher }) => {
  console.log("[cache invalidate]", matcher);
});

const offMiss = observer.misses(({ key }) => {
  console.log("[cache miss]", key);
});
```

## Why this is safe

This phase gives you visibility into:

* miss patterns
* invalidation frequency
* structured errors
* cache size via `metrics()`

…but avoids high-volume hit telemetry and optional platform features.

---

# **19.5 Migration Phase 3 — Replace Manual Cache Events**

Many applications already have custom event code around cache mutations.

For example:

```js
function setUser(id, user) {
  cache.set(`user:${id}`, user);
  appEvents.emit("user-updated", { id, user });
}
```

With Cache Observer, you can move toward cache-native events:

```js
observer.on("set", ({ key, value }) => {
  if (key.startsWith("user:")) {
    console.log("new user cache entry:", key, value);
  }
});

observer.on("update", ({ key, value, prev }) => {
  if (key.startsWith("user:")) {
    console.log("updated user cache entry:", key, { prev, value });
  }
});
```

## Migration guidance

Keep domain events when they represent business actions:

```js
appEvents.emit("user-saved", user);
```

Use observer events for cache mechanics:

```js
observer.on("update", ...)
observer.on("evict", ...)
observer.on("miss", ...)
```

> Tip
> Cache events describe what happened to cached data. Domain events describe why the application did it. Keep those concepts separate.

---

# **19.6 Migration Phase 4 — Replace Manual Subscriptions with `observe()`**

If existing code polls or manually reads cache values:

```js
setInterval(() => {
  renderProfile(cache.get("profile"));
}, 250);
```

Replace it with an exact-key observer:

```js
import { effect } from "./libs/effect-shim.js";

const profile = observer.observe("profile");

const stop = effect(() => {
  renderProfile(profile.value());
});
```

When the cache changes:

```js
cache.set("profile", { name: "Ada" });
```

…the observer updates the signal, and the effect can re-render.

## Cleanup

```js
stop();
profile.stop();
```

## Migration notes

* `observe("profile")` creates a signal initialized from `cache.get("profile")`.
* It updates on `cache.set("profile", value)`.
* It clears to `undefined` on `cache.del("profile")` and `cache.clear()`.

---

# **19.7 Migration Phase 5 — Replace Manual Collection Rebuilds with Pattern Observers**

Existing code often rebuilds lists manually:

```js
function getCachedUsers() {
  const out = [];

  for (const key of cache._raw.keys()) {
    if (key.startsWith("user:")) {
      out.push(cache.get(key));
    }
  }

  return out;
}
```

With Cache Observer:

```js
const users = observer.observe("user:");

const stop = effect(() => {
  const map = users.value();
  const list = Object.values(map);

  renderUsers(list);
});
```

## Why this is better

The observer:

* performs an initial scan
* updates the pattern output on matching `set()`
* removes entries on `del()`
* resets the output on `clear()`

## Gotchas

Pattern observers are best for **stable key membership**.

For value-dependent membership:

```js
observer.observe(({ value }) => value?.active);
```

a key may remain after it stops matching until eviction or clear. Prefer key namespaces or stable tags when possible.

---

# **19.8 Migration Phase 6 — Replace Manual Derived State with `select()`**

Existing code may recompute derived state after every possible mutation:

```js
function renderCart() {
  const subtotal = cache.get("cart:subtotal") || 0;
  const tax = cache.get("cart:tax") || 0;

  renderTotal(subtotal + tax);
}
```

With `select()`:

```js
const total = observer.select(
  (get) => (get("cart:subtotal") || 0) + (get("cart:tax") || 0),
  ["cart:subtotal", "cart:tax"]
);

const stop = effect(() => {
  renderTotal(total());
});
```

## Required migration rule

Always pass explicit dependencies for ordinary key-driven state.

```js
observer.select(selector, ["dep:1", "dep:2"]);
```

Do not rely on dependency-less selectors for key updates:

```js
// Avoid for ordinary key updates
observer.select((get) => get("cart:subtotal"));
```

Dependency-less selectors primarily rerun on internal structural version changes such as `clear()`.

---

# **19.9 Migration Phase 7 — Introduce SWR Revalidation Carefully**

Before enabling revalidation globally, start with a narrow fetcher.

```js
const observer = createCacheObserver(cache, {
  fetcher: async (key, prev, meta, signal) => {
    if (!key.startsWith("api:user:")) return prev;

    const id = key.slice("api:user:".length);

    const res = await fetch(`/api/users/${encodeURIComponent(id)}`, {
      signal,
    });

    if (!res.ok) {
      throw new Error(`Failed to refresh ${key}: ${res.status}`);
    }

    return res.json();
  },
});
```

Then revalidate a limited namespace:

```js
observer.revalidate("api:user:*");
```

## Migration warnings

### `revalidate()` does not await all fetches

```js
await observer.revalidate("api:user:*");
```

This means the launch pass completed, not that every network request finished.

Track completion through `refresh` events:

```js
observer.on("refresh", ({ key, value }) => {
  console.log("refreshed:", key, value);
});
```

### `timeoutMs` does not abort started fetches

```js
observer.revalidate("api:user:*", { timeoutMs: 50 });
```

This stops launching new work after the deadline; it does not cancel requests already started.

---

# **19.10 Migration Phase 8 — Enable Cross-Tab Only After Matchers Are Stable**

Cross-tab coordination is opt-in.

```js
const observer = createCacheObserver(cache, {
  crossTab: { channel: "my-app-cache" },
});
```

Broadcast invalidation:

```js
observer.invalidate("session:*", { broadcast: true });
```

## Safe broadcast matchers

Use serializable matchers:

```js
observer.invalidate("user:*", { broadcast: true });
observer.invalidate({ tag: "auth" }, { broadcast: true });
```

Avoid function matchers for broadcast:

```js
// Avoid
observer.invalidate((key) => key.startsWith("user:"), {
  broadcast: true,
});
```

## Why

* `BroadcastChannel` uses structured cloning.
* `localStorage` fallback uses JSON serialization.
* Functions do not serialize safely.
* Missing/undefined matchers can become “match all” in fallback invalidation logic.

---

# **19.11 Migration Phase 9 — Treat Persistence as Optional, Not Core Storage**

The module has optional persistence support, but it is narrow.

Confirmed behavior:

* writes to `localStorage`
* requires `cache._raw instanceof Map`
* serializes with `stableStringify`
* does not restore on boot
* is scheduled from the revalidation success path, not ordinary `cache.set()` in the provided source

## Safe migration posture

Keep built-in persistence off unless you specifically need it:

```js
const observer = createCacheObserver(cache, {
  persist: false,
});
```

If you need persistence on every write, use a dedicated storage/cache layer or an app-level event plugin:

```js
let timer = 0;

observer.use({
  onEvent({ ev }) {
    if (!["set", "update", "evict", "clear", "invalidate"].includes(ev)) return;

    clearTimeout(timer);

    timer = setTimeout(() => {
      const dump = {};

      for (const [key, rec] of cache._raw.entries()) {
        dump[key] = rec && rec.v !== undefined ? rec.v : rec;
      }

      localStorage.setItem("my-app-cache", JSON.stringify(dump));
    }, 500);
  },
});
```

> Warning
> Do not persist secrets, tokens, private user data, or anything that should not be readable by same-origin JavaScript.

---

# **19.12 Migration Phase 10 — Decide Whether to Use `watch()`**

`watch()` is part of the returned observer surface, but it assumes the underlying signal supports:

```js
signal.subscribe(callback)
```

If your runtime signal implementation does not provide `.subscribe`, `watch()` may throw.

## Compatibility-safe alternative

Use `observe()` plus `effect()`:

```js
import { effect } from "./libs/effect-shim.js";

const h = observer.observe("profile");

const stop = effect(() => {
  console.log("profile changed:", h.value());
});
```

## If `.subscribe()` exists

Then `watch()` is convenient:

```js
const off = observer.watch("profile", (next, prev, meta) => {
  console.log(meta.key, prev, "→", next);
});
```

## Migration recommendation

Use `observe()` + `effect()` as the default unless your project has verified signal `.subscribe()` compatibility.

---

# **19.13 Backward-Compatible Maintenance Guidelines**

If you maintain the module, prefer changes that preserve the existing public surface.

## Safe internal improvements

These can generally be made without changing API shape:

| Improvement                                                       | Why it helps                                              |
| ----------------------------------------------------------------- | --------------------------------------------------------- |
| Add `watch()` fallback to `subscribe()` from `effect-shim.js`     | Prevents runtime failure when signals lack `.subscribe()` |
| Use observed `cache.del()` in fallback invalidation               | Keeps per-key signals and pattern observers consistent    |
| Schedule persistence after `set/del/clear` when `persist` enabled | Matches user expectations                                 |
| Diff tags on update                                               | Prevents stale tag membership                             |
| Remove pattern entries when predicate becomes false               | Makes predicate observers more intuitive                  |
| Close BroadcastChannel on a future destroy API                    | Avoids lifecycle leaks                                    |
| Track active fetch promises for optional await-all behavior       | Helps deterministic refresh workflows                     |

## Changes that may be breaking

| Change                                             | Why it may break existing behavior                     |
| -------------------------------------------------- | ------------------------------------------------------ |
| Making `revalidate()` await all fetches by default | Existing callers may rely on it resolving after launch |
| Emitting per-key `evict` during all invalidations  | More events than before                                |
| Removing old tag memberships automatically         | Existing additive tag workflows may behave differently |
| Treating `null` as a hit                           | Changes hit/miss semantics                             |
| Making `pause()` buffer instead of drop            | Changes memory and replay behavior                     |

---

# **19.14 Suggested Upgrade Path for Maintainers**

A safe versioned improvement path could look like this:

## Patch-level improvements

Good candidates for a patch release:

* fix `watch()` compatibility by using exported `subscribe()` fallback
* improve error messages around missing `.subscribe`
* add internal guards around storage fallback listener
* improve plugin documentation and redaction examples

## Minor-version improvements

Good candidates for a minor release:

* add `destroy()` / `restore()` observer lifecycle method
* persist on ordinary mutations when `persist` is enabled
* make pattern observers remove keys on mismatch
* diff tags on update
* add optional `awaitAll` behavior for `revalidate()`

## Major-version improvements

Good candidates for a major release:

* change default hit/miss semantics around `null`
* change invalidation to emit per-key eviction by default
* change `pause()` semantics from drop to buffer/replay
* make persistence a full load/save subsystem

---

# **19.15 Migration Audit Checklist**

Before shipping Cache Observer integration, verify:

* [ ] exactly one observer is created per cache instance
* [ ] `emitHits` is disabled unless you need read telemetry
* [ ] event logging redacts values
* [ ] pattern observers are stopped when views unmount
* [ ] tags are stable and low-cardinality
* [ ] `select()` calls use explicit deps
* [ ] cross-tab matchers are serializable
* [ ] persistence does not store sensitive data
* [ ] `fetcher` validates keys
* [ ] tests use `await observer.flush()`
* [ ] `watch()` compatibility is verified or avoided
* [ ] invalidation behavior is tested against your real cache adapter

---

# **19.16 Summary**

A safe migration to Cache Observer should happen gradually:

1. attach one observer to the cache
2. disable noisy telemetry (`emitHits: false`)
3. add event diagnostics
4. migrate exact-key reads to `observe()`
5. migrate derived state to `select(..., deps)`
6. introduce pattern/tag observers carefully
7. add SWR `revalidate()` only with validated keys
8. enable cross-tab only with serializable matchers
9. treat persistence as optional unless your cache layer owns durability

The module is strongest when used as a **reactive instrumentation layer** around a stable cache implementation.

---

Reply: **“Begin Chapter 20”** to continue.

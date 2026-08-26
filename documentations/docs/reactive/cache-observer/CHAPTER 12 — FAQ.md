# **RawNode Reactive — cache-observer.js Documentation**

## **CHAPTER 12 — FAQ**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. FAQ Overview**

This chapter answers the most common “gotchas” and design questions that come up when integrating **RawNode Reactive Cache Observer** into real applications—especially when mixing:

* reactive UI signals (`effect-shim.js`)
* cooperative scheduling (`helpers.js`)
* persistence / cross-tab invalidation
* custom cache implementations (Map-based, TTL caches, SWR caches, etc.)

> Note
> This FAQ is **code-truth-first**: each answer reflects what the module *actually does*, not what it “might intend” to do.

---

# **2. Questions & Answers**

## **2.1 What cache interface is required to use `createCacheObserver()`?**

✅ **Confirmed**

`createCacheObserver(cache)` requires only:

* `cache.get(key)`
* `cache.set(key, value, ttl?, swr?)`

Everything else is optional (but unlocks more features):

* `cache.del(key)` (evict behavior + better invalidation support)
* `cache.has(key)` (more accurate “set vs update” detection)
* `cache.clear()` (clear propagation + signal reset)
* `cache.invalidate(matcher)` (native invalidation if your cache supports it)
* `cache.info(key)` (TTL-aware expire detection + SWR metadata for revalidate)
* `cache._raw` (preferred if it’s a `Map`, used for scans, persistence, size)

Minimal compatible cache:

```js
function createSimpleCache() {
  const _raw = new Map();

  return {
    _raw,
    get(key) {
      return _raw.get(key);
    },
    set(key, value) {
      _raw.set(key, value);
      return value;
    },
    del(key) {
      return _raw.delete(key);
    },
    has(key) {
      return _raw.has(key);
    },
    clear() {
      _raw.clear();
    }
  };
}
```

---

## **2.2 Does `createCacheObserver()` mutate my cache object? Can I “uninstall” it?**

✅ **Confirmed**

Yes: `createCacheObserver()` **overrides methods on the passed `cache` object**:

* `cache.get`
* `cache.set`
* `cache.del` (wrapped if present; otherwise it adds a fallback delete path)
* `cache.invalidate`
* `cache.clear`

This is intentional: the observer works by **instrumenting the cache**.

### Can you uninstall / restore originals?

⚠️ **Needs verification (public API)**

The module keeps `orig = { get, set, del, ... }` internally, but it does **not expose** a public “restore” method.

If you need reversible instrumentation, you have two solid options:

**Option A — Wrap the cache before passing it**

```js
const base = createSimpleCache();
const cache = Object.assign({}, base); // clone the method surface
const obs = createCacheObserver(cache);
```

**Option B — Store originals yourself**

```js
const originals = {
  get: cache.get,
  set: cache.set,
  del: cache.del,
  clear: cache.clear,
  invalidate: cache.invalidate,
};

const obs = createCacheObserver(cache);

// later: restore
Object.assign(cache, originals);
```

> Warning
> Restoring methods does **not** automatically stop any signals/effects you created via `observe()`, `select()`, or `watch()`. Those are separate reactive resources.

---

## **2.3 Why do I see “miss” events even when a key exists?**

✅ **Confirmed**

Cache Observer treats a value as a “hit” only when:

* `cache.get(key)` returns something **not null and not undefined**

In other words:

* `0`, `false`, `""` → **hit**
* `null`, `undefined` → **miss**

So if your cache uses `null` as a valid stored value (for “negative caching”), the observer will still classify it as a miss.

**Recommended pattern**: use a sentinel object/value instead of `null`:

```js
const NONE = { __none: true };

cache.set("user:42", NONE);

if (cache.get("user:42") === NONE) {
  // means "known empty" (but still a hit)
}
```

---

## **2.4 Why is `observe("user:*")` or `observe(predicate)` empty at first?**

✅ **Confirmed**

Pattern observers (`glob`, `prefix`, `predicate`, `tag`) do an **initial scan** to build their `{ key: value }` object.

But the scan uses this source of keys:

1. `cache._raw.keys()` if available
2. otherwise `seenKeys` (a Set of keys observed via `cache.set()` since observer creation)

So if:

* your cache does **not** expose `_raw.keys()`
* and the keys were populated **before** the observer was created

…then the observer cannot discover them on initial scan.

### Fix options

**Option A — Provide `_raw` as a Map**

```js
const cache = createSimpleCache(); // exposes _raw: Map
const obs = createCacheObserver(cache);

cache.set("user:1", { name: "A" });

const users = obs.observe("user:*");
console.log(users.value()); // eventually includes user:1
```

**Option B — Warm `seenKeys` by re-setting keys**
If you can’t expose `_raw`, you can “touch” keys by setting them again after observer creation.

> Tip
> This is one of the strongest reasons to keep `_raw` available internally (even if you treat it as “private” in app code).

---

## **2.5 Do predicate observers remove keys when they stop matching?**

✅ **Confirmed**

No—**not on updates**.

When you create a predicate observer like:

```js
const expensive = obs.observe(({ key, value }) => value?.price > 100);
```

The observer adds keys when:

* `match(key, value)` becomes `true`

But it does **not** remove keys when:

* `match(key, value)` later becomes `false` due to an update

Keys are removed only when:

* `cache.del(key)` runs (evict path)
* `cache.clear()` runs (wipe all)

> Warning
> If your predicate depends on **value state**, you must treat predicate observers as **additive** (“once included, stays until eviction”).

### Workaround: model “removal” via eviction

If you truly need “live membership,” use a separate index key and evict keys that shouldn’t match.

---

## **2.6 How do tags work? Do tags update automatically when values change?**

✅ **Confirmed**

Tags are discovered only through an **optional value convention**:

* if a stored value has `value.__tags` and it is an array → those tags are indexed

Example:

```js
cache.set("post:1", { id: 1, title: "Hello", __tags: ["posts", "public"] });
cache.set("post:2", { id: 2, title: "Draft", __tags: ["posts", "drafts"] });

const posts = obs.observe({ tag: "posts" });
console.log(posts.value()); // { "post:1": {...}, "post:2": {...} }
```

### Do tags get removed/updated automatically?

✅ **Confirmed: not fully**

* tags are only **added** when `cache.set()` sees them
* tags are cleaned up when `cache.del(key)` runs (it deletes the key from all tag sets)
* **there is no “diff tags” step** when a value is updated with fewer/different tags

So if a key was tagged once, and later you set a value without `__tags`, that key can remain indexed under old tags until eviction.

> Tip
> If you need strict tag correctness, enforce tagging rules in your cache layer (e.g., always include `__tags` consistently).

---

## **2.7 What’s the difference between `obs.invalidate(...)` and `cache.invalidate(...)`?**

✅ **Confirmed**

* `obs.invalidate(matcher, opts?)` is a convenience that:

  1. calls `cache.invalidate(matcher)` (the *instrumented* invalidate method)
  2. optionally broadcasts the invalidation (`opts.broadcast === true`)

So:

```js
obs.invalidate("user:*", { broadcast: true });
```

is the “high-level API” version.

### Important nuance

`createCacheObserver()` **also overrides** `cache.invalidate` internally. So calling either:

* `obs.invalidate(...)`
* `cache.invalidate(...)`

will go through the observer’s invalidate wrapper.

---

## **2.8 Why did invalidation not trigger per-key `evict` events / signal updates?**

⚠️ **Needs careful attention (confirmed behavior, but surprising)**

The internal invalidation implementation does this:

* if the original cache had its own `invalidate()` method → it calls that
* otherwise it loops keys and deletes them

During the loop, it prefers calling the **original** `del` when available:

* `orig.del(k)` (bypasses the observer’s `cache.del` wrapper)
* else it falls back to `cache.del(k)` (which would be instrumented)

So if your cache provides `del()` and **does not provide** a specialized `invalidate()`, the observer’s fallback invalidation path may delete keys via `orig.del`, which can bypass:

* `evict` events
* key signal updates
* pattern observer cleanup

> Warning
> If you rely on consistent `evict` semantics, implement `cache.invalidate()` in the cache itself, or ensure invalidation uses the instrumented delete path in your own wrapper.

---

## **2.9 Why doesn’t `persist: true` write to localStorage after `cache.set()`?**

✅ **Confirmed**

Persistence is implemented (`persistNow`, `schedulePersist`), but **persistence scheduling is only called inside `revalidate()`**, not inside `cache.set()` / `cache.del()`.

So with current code behavior:

* `persist` does **not** automatically persist normal `cache.set()` usage
* it *does* persist after successful `revalidate()` refreshes

### Recommended workaround: persist in user-land via events

You can treat persistence as an app concern and persist from an event handler:

```js
const obs = createCacheObserver(cache, {
  persist: false, // disable built-in so there's no confusion
});

function persistSnapshot() {
  const dump = Object.fromEntries(cache._raw.entries());
  localStorage.setItem("rnr-cache", JSON.stringify(dump));
}

const offSet = obs.on("set", persistSnapshot, { lane: "low" });
const offUpdate = obs.on("update", persistSnapshot, { lane: "low" });
const offEvict = obs.on("evict", persistSnapshot, { lane: "low" });
```

> Tip
> For large caches, debounce/throttle `persistSnapshot()` aggressively (250–1000ms), and consider storing only values (not metadata).

---

## **2.10 What matcher shapes are supported across `observe()`, `invalidate()`, and `revalidate()`?**

✅ **Confirmed (but inconsistent across APIs)**

### `observe(keyOrMatcher, opts?)` supports:

* exact string key: `"user:1"`
* glob string: `"user:*"`
* prefix marker: `"user:"` (colon suffix means prefix)
* predicate: `(ctx) => boolean` where `ctx = { key, value }`
* tag object: `{ tag: "posts" }`

### `invalidate(arg)` supports:

* `null` / `undefined` → match all
* string → treated as glob pattern (even if no `*`)
* `{ tag: string }`
* function predicate → called as `predicate(key)` (**key only**, not `{key,value}`)

### `revalidate(keyOrMatcher)` supports:

* string → treated as glob pattern
* `{ tag: string }`
* function predicate → called as `predicate(key)` (**key only**)
* otherwise treated as exact key string

> Warning
> Do **not** assume the same predicate signature everywhere:
>
> * `observe(fn)` → `fn({ key, value })`
> * `invalidate(fn)` / `revalidate(fn)` → `fn(key)`

---

## **2.11 Does `revalidate()` run requests concurrently? Does it cancel in-flight fetches?**

✅ **Confirmed**

* It uses a **singleflight** map (`inFlight`) per key:

  * if a key is already revalidating, it skips starting another for that key

* It does **not** implement a concurrency limit explicitly, but the work is time-sliced:

  * it schedules one key, yields, schedules another, yields, etc.

So in practice, it can still end up with multiple concurrent requests over time.

### Cancellation

🧪 **Partial support**

* If `AbortController` exists, it creates one per key and passes `signal` to the `fetcher`.
* But the module does **not** expose a public API to abort in-flight fetches.
* A `timeoutMs` stops *starting new keys*, but does not abort already-started fetches.

---

## **2.12 What does `pause()` actually do? Will I “miss updates”?**

✅ **Confirmed**

`pause()` stops enqueuing observer work:

* `enqueue(fn, lane)` early-returns when paused
* so signal updates, pattern updates, and event emissions will not run

But the underlying cache operations still occur:

* `cache.set()` still writes
* `cache.get()` still reads

### Yes: you can miss reactive updates during pause

Because work isn’t queued, there is no backlog to flush later. When you call `resume()`, it just resumes normal operation for future events.

> Tip
> Use `pause()` for short “maintenance windows” (e.g., bulk warmups) only if you don’t need intermediate reactive notifications.

---

## **2.13 Is there a strict ordering guarantee between signal updates and event handlers?**

✅ **Confirmed: partial ordering only**

On `cache.set(key, value)`:

1. The observer schedules a task that calls `signal.set(value)`
2. That same task calls `emit("set"/"update", ...)`, which schedules the event emission

So at minimum:

* the **signal is set before the event emission is queued**

However:

* actual execution order across lanes and scheduled work depends on the cooperative scheduler
* subscribers/effects triggered by `signal.set(...)` can enqueue their own work

**Practical guidance:**

* If you need “react to value changes,” use `watch(key, ...)`
* If you need “react to cache semantics (hit/miss/evict),” use `on(event, ...)`

---

## **2.14 Can I use this module in SSR / Node?**

✅ **Confirmed (with feature gating)**

The module is written with environment guards and can run in non-browser contexts.

But some capabilities are browser-dependent:

* `persist` requires `localStorage`
* cross-tab requires `BroadcastChannel` or `window.addEventListener("storage", ...)`
* scheduling modes `"raf"` and `"idle"` require `requestAnimationFrame` / `requestIdleCallback`

In Node/SSR, the scheduler falls back to microtasks.

> Warning
> The localStorage fallback cross-tab listener uses `window.addEventListener(...)` (not `globalThis`). In “non-window” environments that still expose `localStorage`, cross-tab may fail silently (caught by try/catch).

---

# **3. Summary**

You can think of Cache Observer as three layers:

1. **Instrumentation layer** (wraps `cache.get/set/del/clear/invalidate`)
2. **Reactive layer** (per-key signals + pattern observers + selectors)
3. **Operational layer** (event bus + cooperative scheduler + optional revalidate/persist/cross-tab)

If something feels “off,” the answer is usually in one of these:

* key discovery (`_raw` vs `seenKeys`)
* nullish value semantics (`null`/`undefined` → miss)
* additive observers (predicate/tag membership isn’t fully “diffed”)
* invalidate paths (may bypass instrumentation depending on cache shape)

---

Reply: **“Begin Chapter 13”** to continue.

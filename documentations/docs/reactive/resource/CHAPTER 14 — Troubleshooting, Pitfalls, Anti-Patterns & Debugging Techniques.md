# **RawNode Reactive Resource — `resources/assets/js/reactive/libs/resource.js` Documentation**

## **CHAPTER 14 — Troubleshooting, Pitfalls, Anti-Patterns & Debugging Techniques**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Why Debugging `resource()` Feels “Different”**

`resource()` is not just “a fetch wrapper”. It’s a **reactive**, **cache-backed**, **time-sliced** system with multiple update paths:

1. **Direct refresh path** (`refresh()` → fetcher → `cache.set()` → signals update)
2. **Cache/SWR path** (the internal `cache.resource()` handle can revalidate and update)
3. **Async event queue** (events + hooks are dispatched via a cooperative queue, not synchronously)

That means issues often come from:

* **Key mismatches / key collisions**
* **Accidentally using multiple caches**
* **Async scheduling** (events/callbacks running later than expected)
* **Abort + retry interactions**
* **Cleanup assumptions** (especially `onCleanup()`; see §6)

> Note
> The built-in event system and plugin bus are explicitly “best effort” and swallow errors in handlers (they `try/catch` and never rethrow). If your logger throws, it will fail silently.

---

# **2. Troubleshooting Matrix (Symptom → Cause → Fix)**

Use this as a “fast triage” guide. Each row includes the **most code-faithful** causes based on `resource.js`.

| Symptom                                                                       | Likely Cause                                                                                                                                                                                       | What to Inspect                                                                       | Fix                                                                                                                                                                    |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status()` stays `"idle"` even though `data()` has a value                    | Cache has data (or `initialData` was set), but no fetch ever completed (only `"success"` maps to `"ready"`); also `initialData` does **not** seed the cache or `updatedAt`                         | `status()`, `updatedAt()`, `peek()` vs `data()`                                       | Treat `"idle"+data` as “ready enough”, or call `refresh()` once; for SSR seed the **cache** via `rehydrate(cache, snap)` before creating resources                     |
| `peek()` is `undefined` but `data()` is not                                   | `data` signal may be initialized from `initialData`, but `peek()` reads the cache (`cache.peek`)                                                                                                   | `data()`, `peek()`, `initialData` usage                                               | If you need `peek()` to reflect the value, use `mutate(value)` (writes cache), or seed cache via `rehydrate()` / `cache.set()`                                         |
| Two resources with “the same key” both call `refresh()`, but only one updates | **Anti-pattern:** they don’t share a cache instance. `SINGLEFLIGHT` dedupes by key and returns the same Promise, but the cache write-through happens only inside the first resource’s `_runOnce()` | Are you passing a shared `opts.cache`? Is your `opts.key` identical across instances? | **Always share a cache** when you want dedupe + shared results: `const cache = createCache(...); resource(fetcher, { cache, key: ... })`                               |
| “Too many network requests” for the same data                                 | Keys differ (stringification mismatch), `dedupeWindow` too small, key changes due to params, or focus/online invalidations triggering revalidation                                                 | Your computed key string; `opts.dedupeWindow`; cache policy `dedupeInterval`          | Provide a stable `opts.key`, increase `dedupeWindow`, and share cache; also check cache focus/online triggers (see §6.3)                                               |
| `get()` throws a Promise (unexpected)                                         | `opts.suspense === true` and resource is loading or has no data                                                                                                                                    | Is `suspense` enabled? `status()` and `data()`                                        | Only call `get()` under a Suspense-aware boundary, or call `peek()`/`data()` instead. If you want “never throw”, don’t enable `suspense`.                              |
| `get()` throws an error even after successful loads                           | `status() === "error"` and `error()` has a value                                                                                                                                                   | `status()`, `error()`                                                                 | Use `subscribe()` or `on("error")` to observe errors; handle them before calling `get()` again                                                                         |
| `cancel()` makes the resource go to `"error"`                                 | Abort is treated like any other rejection; there is no AbortError special-case handling                                                                                                            | Does your fetcher reject on abort?                                                    | Handle abort explicitly in your fetcher (swallow/return) or tolerate `"error"` state after cancel; consider emitting your own “cancelled” semantics via `on("cancel")` |
| `onSuccess`/`onError` feels delayed or out-of-order                           | Callbacks are **enqueued** into the resource’s cooperative queue (time-sliced)                                                                                                                     | `opts.priority`, `opts.schedule`, any heavy queue usage                               | For debugging, set `priority:"high"` and `schedule:{mode:"microtask", sliceMs:50}`. Don’t assume hooks run synchronously with state changes                            |
| `dehydrate()` returns empty entries                                           | `dehydrate()` creates a *new* cache and serializes it; it cannot access the resource’s internal cache                                                                                              | Output of `dehydrate()`                                                               | **Don’t rely on `dehydrate()`** for real SSR state. Instead serialize your real app cache: `cache.serialize(...)`                                                      |

---

# **3. The 3 Debug Primitives You Always Have**

## **3.1 Live state snapshot (no tooling required)**

Every resource instance exposes signals as functions:

```js
console.log({
  data: res.data(),
  error: res.error(),
  status: res.status(),
  isLoading: res.isLoading(),
  updatedAt: res.updatedAt(),
  isStale: res.isStale(),
});
```

These are stable signals created once per resource instance.

## **3.2 Subscribe to state changes (`subscribe`)**

`subscribe(fn)` runs inside an internal effect and will call you whenever `data/error/status` change (as observed by that effect).

```js
const stop = res.subscribe(({ data, error, status }) => {
  console.log("[resource state]", status, { data, error });
});

// later
stop();
```

> Tip
> If you need “push updates” for UI and don’t care about event names, `subscribe()` is usually the most reliable debugging tap.

## **3.3 Listen to named events (`on`)**

Resources have a small event bus:

* `on(name, handler)` subscribes
* events are emitted through a cooperative queue
* handler errors are swallowed (so log, don’t throw)

```js
const off = res.on("success", ({ key, value }) => {
  console.log("✅ success", key, value);
});

res.on("error", ({ key, error }) => {
  console.log("❌ error", key, error);
});
```

Confirmed events emitted by this module include:

* `"refresh"` (start of `_runOnce`)
* `"success"`
* `"error"`
* `"revalidate"` (after successful `prefetch`)
* `"mutate"`
* `"cancel"`
* `"dispose"`
* `"stale"` (synthetic when underlying cache says stale while ready)

> Note
> The `ResourceStatus` typedef includes `"stale"`, but in this implementation, the “stale” concept is primarily surfaced as `isStale()` and the `"stale"` event (not as a persistent `status()` value). The code never explicitly sets `status("stale")` (✅ confirmed by inspection).

---

# **4. Instrumentation That Scales: `useResourcePlugin()`**

`useResourcePlugin(plugin)` registers a **global** plugin object. Any of these hooks can exist; missing hooks are ignored; errors are swallowed.

Observed plugin hook names used by `resource.js`:

* `onResourceCreate({ key })`
* `onRequestStart({ key, reason })`
* `onRequestEnd({ key })`
* `onResourceEvent({ name, payload, key })`
* `onDispose({ key })`

### Example: a minimal debug plugin

```js
import { useResourcePlugin } from "./resource.js";

const off = useResourcePlugin({
  onResourceCreate({ key }) {
    console.log("[resource:create]", key);
  },
  onRequestStart({ key, reason }) {
    console.log("[resource:req:start]", key, reason);
  },
  onRequestEnd({ key }) {
    console.log("[resource:req:end]", key);
  },
  onResourceEvent({ name, payload, key }) {
    console.log("[resource:event]", name, key, payload);
  },
  onDispose({ key }) {
    console.log("[resource:dispose]", key);
  },
});

// later: off();
```

> Tip
> Prefer plugin hooks when debugging **many** resources at once. Prefer `res.subscribe()` when debugging **one** resource’s “why didn’t my UI update?” issue.

---

# **5. Key Bugs: Collisions, Drift, and “Why is it Using the Wrong Data?”**

## **5.1 Default keying is stable… but not always safe**

If you don’t pass `opts.key`, `resource()` generates a key via `stableStringify(args)`.

That serializer:

* sorts object keys
* supports cycles via `{"$ref":N}`
* uses `Object.keys(v)` for objects

### The gotcha: non-plain objects can collapse to `{}`

`Date`, `Map`, `Set`, class instances with no enumerable fields → `Object.keys()` may be empty → the key becomes `{}`.

**Symptom:** different params return the same cached data.

**Fix:** provide explicit keying:

```js
import { resource } from "./resource.js";

const userRes = resource(fetchUser, {
  key: (id) => `user:${id}`, // ✅ explicit, collision-free
});
```

## **5.2 Key drift when you pass “fresh objects” each time**

Even when `stableStringify` works, if you call:

```js
res.load({ id: 1, t: Date.now() }); // changes every call → different key every time
```

you’ll create endless keys and defeat caching.

**Fix:** only key on stable identity fields:

```js
const res = resource(fetchUser, {
  key: (params) => `user:${params.id}`,
});
```

---

# **6. Lifecycle & Cleanup Gotchas (Important)**

## **6.1 `onCleanup()` is a no-op unless a reactive computation is running**

In the underlying reactivity core:

* `onCleanup(fn)` **returns immediately** if there is no active computation (`CURRENT === null`)

This matters because `resource()` uses `onCleanup()` to remove global event listeners for:

* `revalidateOnFocus` (`visibilitychange`, `focus`)
* `revalidateOnReconnect` (`online`)

### The pitfall

If you create a resource at “top level” (typical module init / app bootstrap), there is no active reactive computation.

So:

* the listeners may be added
* **but never removed** (because `onCleanup()` won’t register)

✅ This is a **real risk** based on the code paths above.

### Safe patterns

**Pattern A (recommended): manage focus/online yourself**
Leave `revalidateOnFocus/revalidateOnReconnect` off and set your own listeners with explicit cleanup:

```js
const res = resource(fetcher);

function onFocus() { res.refresh({ reason: "focus" }).catch(() => {}); }
addEventListener("focus", onFocus);

// later (explicit teardown)
removeEventListener("focus", onFocus);
res.dispose();
```

**Pattern B: create the resource inside an `effect()` so `onCleanup()` works**
If you *do* want the built-in `revalidateOnFocus` cleanup to register, you can “host” the resource inside an effect:

```js
import { effect } from "./effect-shim.js";
import { resource } from "./resource.js";

let res;

const stop = effect((cleanup) => {
  res = resource(fetcher, { revalidateOnFocus: true });

  cleanup(() => {
    res.dispose();
  });
});

// later: stop(); // triggers effect cleanup
```

> Warning
> This is lifecycle-sensitive. If you don’t have a predictable teardown point, avoid the built-in focus/reconnect options and wire them yourself.

## **6.2 `.dispose()` does not remove focus/online listeners**

`dispose()`:

* unsubscribes cache mirror effects
* cancels handle
* aborts controller
* clears events
* emits `"dispose"` and plugin hook `onDispose`

It does **not** remove `addEventListener` hooks registered earlier. Those are only removed by `onCleanup()` callbacks.

## **6.3 “Why does it refetch on focus even if I didn’t ask for it?”**

Even if you do **not** set `revalidateOnFocus`, `createCache()` defaults to:

* `staleOnFocus: true`
* `staleOnReconnect: true`

…and it installs global listeners that invalidate the underlying reactive map.

So you may still see background revalidation if:

* you’re using the default auto-created cache
* your keys have SWR/TTL behavior

**Fix:** pass your own cache with focus/reconnect disabled:

```js
import { createCache } from "./create-cache.js";
import { resource } from "./resource.js";

const cache = createCache({
  staleOnFocus: false,
  staleOnReconnect: false,
});

const res = resource(fetcher, { cache });
```

---

# **7. Abort, Retry, and “Phantom Errors”**

## **7.1 Abort is treated as an error unless your fetcher handles it**

`refresh()`:

* aborts the previous request
* creates a new AbortController
* calls your fetcher with `{ signal }`
* any rejection sets `status("error")` and `error(e)`

If you frequently refresh or cancel, you can see abort rejections.

### Fetcher pattern: swallow abort

```js
async function fetcher(params, { signal }) {
  try {
    const r = await fetch(`/api/user/${params.id}`, { signal });
    if (!r.ok) throw new Error("bad_status");
    return await r.json();
  } catch (e) {
    // Treat abort as non-error (common pattern)
    if (e && (e.name === "AbortError" || e.code === "ABORT_ERR")) {
      return undefined; // or return last known value if you track it
    }
    throw e;
  }
}
```

> Note
> Returning `undefined` will not automatically update cache (because cache writes happen only on successful `refresh()` resolution); choose a strategy that matches your UI expectations.

## **7.2 Retry can amplify failures during outages**

`refresh()` merges retry config with defaults:

* `{ attempts: 1, backoff: "exponential", baseDelayMs: 250, maxDelayMs: 2000 }`

If you set `attempts` high and the endpoint is down, you’ll see repeated attempts with backoff.

**Debug tip:** temporarily force `attempts: 1` to isolate root cause.

---

# **8. Suspense & “Why Did My Render Crash?”**

## **8.1 `get()` can throw a Promise (Suspense mode)**

If `opts.suspense === true` and:

* `status() === "loading"`, **or**
* `data() === undefined`

then `get()` throws `refresh({ reason: "suspense" })` (a Promise).

If you call this in non-Suspense code, it will look like a crash.

### Safer alternatives

* Use `data()` to read value without throwing
* Use `peek()` to read cache without affecting LRU
* Use `isLoading()` / `status()` to gate UI paths

---

# **9. SSR / Hydration Troubleshooting (Reality Check)**

## **9.1 `dehydrate()` is best-effort and not a real extractor**

The module itself states the resource instance doesn’t expose its cache, and the helper is “best-effort”.

In practice, `dehydrate()` creates a brand-new cache and serializes it—so it won’t contain your app’s live data unless persistence side-effects happen to fill it.

### Correct approach (recommended)

Own your cache at the app level:

```js
import { createCache } from "./create-cache.js";
import { resource } from "./resource.js";

const cache = createCache({ ttl: 30_000, swr: 30_000 });

const userRes = resource(fetchUser, { cache, key: (id) => `user:${id}` });

// SSR: use `cache.serialize()`, not `dehydrate(userRes)`
const snap = cache.serialize();
```

## **9.2 Client hydration: `rehydrate(cache, snap)` + optional revalidate**

`rehydrate(cache, snap)` calls `cache.hydrate(snap)` and can optionally invalidate everything after first paint (microtask).

**Symptom:** “It refetches everything immediately after hydration.”
**Cause:** `revalidateOnHydrate: true` triggers `cache.invalidate(() => true)`.

---

# **10. Debugging Checklist (Print This)**

When something looks wrong:

1. **Print state:** `status()`, `data()`, `error()`, `updatedAt()`, `isStale()`.
2. **Check key stability:** do you supply `opts.key`? Are you passing non-plain objects?
3. **Confirm cache ownership:** if multiple resources should share data, they must share `opts.cache`.
4. **Observe events:** `res.on("refresh"/"success"/"error", ...)`.
5. **Observe state transitions:** `res.subscribe(...)`.
6. **If focus/online behavior is surprising:** remember cache installs focus/online invalidations by default.
7. **If cleanup matters:** do not assume `onCleanup` works outside an active computation.

---

# **11. Summary**

Debugging `resource()` becomes straightforward once you remember:

* State comes from **two places**: your explicit `refresh()` *and* the cache’s SWR machinery.
* A stable `key` + shared `cache` is the foundation of correctness.
* Events/hooks are **asynchronous** and **time-sliced** by design.
* Cleanup via `onCleanup()` depends on an active reactive computation; otherwise it won’t register.
* SSR helpers exist, but real apps should serialize/rehydrate the **app-level cache**, not the resource instance.

---

Reply: “Begin Chapter 15” to continue.

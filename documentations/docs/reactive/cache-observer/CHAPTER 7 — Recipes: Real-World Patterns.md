# **RawNode Reactive — cache-observer.js Documentation**

## **CHAPTER 7 — Recipes: Real-World Patterns**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Gives You**

This chapter is a toolbox of **copy/paste-ready patterns** for using `createCacheObserver(cache, opts)` in real applications.

You’ll learn how to:

* Reactively bind UI to cache keys (single key and key groups)
* Drive **prefetch + SWR revalidation** from misses and navigation
* Do **cross-tab invalidation** safely (BroadcastChannel + storage fallback)
* Build **devtools-grade instrumentation** via the observer plugin bus
* Avoid subtle pitfalls (coalescing lanes, tag indexing, dependency selection)

> Note
> All recipes below assume you already created an observer using `createCacheObserver(cache, opts)` and understand the high-level API (covered in earlier chapters).

---

# **2. Shared Setup Used By Recipes**

The observer requires a cache with at least:

* `cache.get(key)`
* `cache.set(key, value, ttl?, swr?)`

For many features (scan keys, size, persistence), the observer also looks for:

* `cache._raw` (ideally a `Map`)
* optional: `cache.del`, `cache.has`, `cache.clear`, `cache.info`, `cache.invalidate`

Here’s a **minimal Map-backed cache** suitable for demos:

```js
// demo-cache.js
export function createMapCache() {
  const _raw = new Map(); // key -> { v, t0, ttl }

  return {
    _raw,

    get(key) {
      const rec = _raw.get(key);
      if (!rec) return undefined;

      // TTL expiry (best-effort)
      const age = Date.now() - rec.t0;
      if (rec.ttl > 0 && age >= rec.ttl) {
        _raw.delete(key);
        return undefined;
      }

      return rec.v;
    },

    set(key, value, ttl = 0 /* ms */, swr = 0 /* unused here */) {
      _raw.set(key, { v: value, t0: Date.now(), ttl: ttl | 0 });
      return true;
    },

    has(key) {
      return _raw.has(key);
    },

    del(key) {
      return _raw.delete(key);
    },

    clear() {
      _raw.clear();
    },

    // Optional but enables observer "expire" detection on miss when TTL elapsed
    info(key) {
      const rec = _raw.get(key);
      if (!rec) return null;
      return { ttl: rec.ttl, age: Date.now() - rec.t0 };
    },
  };
}
```

And the observer:

```js
import { createMapCache } from "./demo-cache.js";
import { createCacheObserver } from "./cache-observer.js";
import { effect } from "./effect-shim.js";

const cache = createMapCache();

const observer = createCacheObserver(cache, {
  schedule: "microtask", // "microtask" | "raf" | "idle"
  budgetMs: 7,           // cooperative slice budget (1..50)
  emitHits: true,
});
```

> Tip
> If you’re writing tests, use `await observer.flush()` after cache activity to drain the observer’s internal event queues deterministically.

---

# **3. Recipe: Reactive UI Binding To One Key**

## Scenario

You want a UI (or any reactive consumer) to update whenever `cache.set("user:42", ...)` runs.

## Code

```js
import { createMapCache } from "./demo-cache.js";
import { createCacheObserver } from "./cache-observer.js";
import { effect } from "./effect-shim.js";

const cache = createMapCache();
const observer = createCacheObserver(cache);

const handle = observer.observe("user:42"); // exact key observer
const userSig = handle.value;              // signal-like getter

effect(() => {
  // Tracks userSig() and reruns when observer updates it.
  console.log("user:42 changed ->", userSig());
});

// Writes flow through the observer (cache.set is instrumented)
cache.set("user:42", { id: 42, name: "Ada" });
cache.set("user:42", { id: 42, name: "Ada Lovelace" });

// Later, stop observing
handle.stop();
```

## Explanation

* `observe("user:42")` creates (or reuses) a **per-key signal** stored inside the observer.
* `cache.set()` updates that signal asynchronously through the observer’s scheduler lanes.
* Effects re-run based on signal reads.

## Gotchas + Best Practices

* **Nullish values (`null` / `undefined`) are treated as misses** by the observer’s `cache.get()` wrapper (`v != null` is the “hit” check). If your cache stores `null` as a legitimate value, this observer will treat it like missing.
* `handle.stop()` **only decrements observer listener count**. It does **not** remove the internal key signal from memory (the signal remains cached in `keySignals`). For long-lived apps with unbounded key space, prefer **pattern observers** that you can stop, and avoid generating infinite unique keys.

---

# **4. Recipe: Observe A Whole Namespace With Prefix Or Glob**

## Scenario

You want a reactive object that always reflects all keys in a namespace:

* `user:*` or `user:` → prefix
* `user:*:settings` → glob

## Code (Prefix)

```js
import { createMapCache } from "./demo-cache.js";
import { createCacheObserver } from "./cache-observer.js";
import { effect } from "./effect-shim.js";

const cache = createMapCache();
const observer = createCacheObserver(cache, { schedule: "idle", budgetMs: 10 });

// "user:" is treated as a prefix matcher by observe()
const users = observer.observe("user:", { lane: "normal" });

effect(() => {
  const obj = users.value();
  console.log("users keys:", Object.keys(obj));
  // obj["user:1"] -> value, etc
});

cache.set("user:1", { id: 1, name: "A" });
cache.set("user:2", { id: 2, name: "B" });
cache.del("user:1");

// Stop when done
users.stop();
```

## Code (Glob)

```js
const userSettings = observer.observe("user:*:settings");

cache.set("user:1:settings", { theme: "dark" });
cache.set("user:2:settings", { theme: "light" });
```

## Explanation

* For non-exact patterns, `observe()` returns a signal holding an object shaped like:

```js
{
  "user:1": { ... },
  "user:2": { ... }
}
```

* Initial population performs a **time-sliced scan** of keys from `cache._raw.keys()` (if present) or the observer’s internal `seenKeys`.

## Gotchas + Best Practices

* Initial fill is **progressive** under time slicing. You may see partial results briefly on huge caches.
* Lane choice matters:

  * `"high"`: prioritizes responsiveness
  * `"normal"`: default
  * `"low"`: best-effort (can be coalesced)
* **Important coalescing caveat (LOW lane):** pattern updates set a coalesce id of `"pat:" + key`. If you have **multiple pattern observers** on `"low"`, updates for the same key may coalesce in a way that can drop some observers’ updates. Prefer `"normal"` for correctness when multiple observers exist.

---

# **5. Recipe: Tag-Based Grouping + Group Invalidate**

## Scenario

You want to invalidate or observe “groups” like:

* `tag: "feed"`
* `tag: "auth"`
* `tag: "product:catalog"`

## Code

```js
import { createMapCache } from "./demo-cache.js";
import { createCacheObserver } from "./cache-observer.js";
import { effect } from "./effect-shim.js";

const cache = createMapCache();
const observer = createCacheObserver(cache);

// Tag index is populated when values have { __tags: [] }
cache.set("post:1", { id: 1, title: "Hello", __tags: ["feed"] });
cache.set("post:2", { id: 2, title: "World", __tags: ["feed"] });
cache.set("session", { userId: 42, __tags: ["auth"] });

const feed = observer.observe({ tag: "feed" });

effect(() => {
  console.log("feed snapshot:", feed.value());
});

// Invalidate all "feed" keys
observer.invalidate({ tag: "feed" });

// Stop observing
feed.stop();
```

## Explanation

* The observer maintains an internal `tagIndex: Map<tag, Set<key>>`.
* A value is considered “tagged” if it has `value.__tags` as an array.
* `observe({ tag })` uses the `tagIndex` to match keys.

## Gotchas + Best Practices

> Warning
> Tag indexing is **observer-driven**, not cache-driven.

* **Tag membership is only learned via instrumented `cache.set()` calls.**
  If your cache already had entries before the observer was installed, those keys will not be present in `tagIndex` until they’re set again.
* Tag cleanup happens on `cache.del()` and `cache.clear()`.
  There is **no explicit “remove old tags on update” step**. If you change a key’s tags over time, old tag memberships can become stale unless you enforce a policy (e.g., delete then set, or include stable tags only).

---

# **6. Recipe: Miss-Driven Fetch (SDSPA Fallback Pattern)**

## Scenario

In SPA/SDSPA style apps, you often do:

1. Try cache
2. If missing → fetch
3. Save to cache → UI updates

This recipe uses the observer’s `"miss"` event to trigger fetches.

## Code

```js
import { createMapCache } from "./demo-cache.js";
import { createCacheObserver } from "./cache-observer.js";

const cache = createMapCache();
const observer = createCacheObserver(cache);

const inFlight = new Set();

// When cache.get(key) misses, observer emits "miss"
observer.misses(async ({ key }) => {
  if (!key.startsWith("user:")) return;
  if (inFlight.has(key)) return;

  inFlight.add(key);
  try {
    const id = key.split(":")[1];
    const data = await fetch(`/api/users/${id}`).then(r => r.json());
    cache.set(key, data, 60_000);
  } finally {
    inFlight.delete(key);
  }
}, { lane: "high" });

// Somewhere in your app:
cache.get("user:42"); // miss -> fetch -> set -> observers update
```

## Explanation

* The observer wraps `cache.get()` and emits `"miss"` events when the returned value is nullish.
* Your miss handler can fetch the value and call `cache.set()`.
* Any UI bound via `observe("user:42")`, `watch("user:42")`, or `select(...)` will update when the set completes.

## Gotchas + Best Practices

* The observer emits `"miss"` **asynchronously** (queued on the LOW lane). The miss handler itself runs later via the observer scheduler.

  * If you need an **immediate** fallback fetch (blocking), do it directly where you call `get()`—and treat `"miss"` as an instrumentation hook.
* Avoid `cache.get(key)` inside your `"miss"` handler unless you guard against loops.

---

# **7. Recipe: SWR Revalidation With `fetcher` + `revalidate()`**

## Scenario

You want “stale-while-revalidate” behavior:

* Serve cached data immediately
* Refresh it in the background
* Update observers when refreshed

## Code

```js
import { createMapCache } from "./demo-cache.js";
import { createCacheObserver } from "./cache-observer.js";

const cache = createMapCache();

const observer = createCacheObserver(cache, {
  fetcher: async (key, prev, meta, signal) => {
    // prev: previous cached value (may be undefined)
    // meta: { age: orig.info(key) || null }
    // signal: AbortSignal (if AbortController is available)
    const res = await fetch(`/api/cache/${encodeURIComponent(key)}`, { signal });
    if (!res.ok) throw new Error(`Fetch failed: ${res.status}`);
    return res.json();
  },
});

// Seed cache (fast render)
cache.set("feed:home", [{ id: 1 }, { id: 2 }], 30_000);

// Later: background refresh all feed keys
observer.revalidate("feed:*", { timeoutMs: 2000, broadcast: false });

// You can observe refresh lifecycle via events
observer.on("revalidate", ({ key }) => console.log("revalidating", key));
observer.on("refresh", ({ key, value }) => console.log("refreshed", key, value));
observer.on("error", (e) => console.warn("observer error", e));
```

## Explanation

* `revalidate(matcher)` expands matcher → key list (glob, tag, predicate, or exact key)
* Each key runs through a **singleflight** map (`inFlight`) so the same key won’t be fetched twice concurrently.
* For each key:

  * emits `"revalidate"` (HIGH lane)
  * calls `fetcher(key, prev, meta, signal)`
  * sets refreshed value with `cache.set(key, v)` (which triggers observers)
  * emits `"refresh"` (NORMAL lane)

## Gotchas + Best Practices

* `revalidate()` schedules fetch promises but does **not** await them as a group (it time-slices the *launching* of work). If you need a “wait until all refreshed” primitive, you’ll need an app-level tracker (e.g., count active inFlight via events).
* `timeoutMs` stops launching new revalidations after the deadline, but **already-started fetches continue** (no automatic abort on timeout).
* If `fetcher` is not provided (or not a function), `revalidate()` becomes a no-op.

---

# **8. Recipe: SPA Navigation Hook — Invalidate On Route Changes**

## Scenario

On navigation, you often want to invalidate route-scoped cache:

* `/products/42` → invalidate `product:42:*`
* moving between routes → invalidate `route:*` or `page:*`
* prefetch on hover, then revalidate on enter

This recipe is router-agnostic: it works with any navigation signal.

## Code (Minimal “Navigation Emitter”)

```js
import { createMapCache } from "./demo-cache.js";
import { createCacheObserver } from "./cache-observer.js";

const cache = createMapCache();
const observer = createCacheObserver(cache);

// Simple navigation event source (replace with your router)
const nav = new EventTarget();

nav.addEventListener("navigate", (e) => {
  const { to } = e.detail;

  // Example policy: clear route-scoped cache on navigation
  observer.invalidate("route:*");

  // Example: invalidate product details when leaving product route
  // (Your real route parsing may be richer)
  const m = String(to).match(/\/products\/(\d+)/);
  if (m) {
    const id = m[1];
    observer.invalidate(`product:${id}:*`);
  }
});

// Somewhere: navigation occurs
nav.dispatchEvent(new CustomEvent("navigate", { detail: { to: "/products/42" } }));
```

## Explanation

* The observer already implements `cache.invalidate(arg)` instrumentation.
* Your app can choose invalidation granularity (single key, glob, prefix, tags, predicate).

## Gotchas + Best Practices

* Prefer invalidating **namespaced keys** (`product:42:*`) over calling `clear()`.
* If you use `invalidate(..., { broadcast: true })` (see next recipe), consider whether route invalidations are local-only or cross-tab.

---

# **9. Recipe: Cross-Tab Invalidation + Revalidation (Multi-Tab Safety)**

## Scenario

You want:

* Tab A logs out → Tab B must invalidate auth/session cache
* Tab A refreshes data → Tab B optionally revalidates too

## Code

```js
import { createMapCache } from "./demo-cache.js";
import { createCacheObserver } from "./cache-observer.js";

const cache = createMapCache();

const observer = createCacheObserver(cache, {
  crossTab: { channel: "my-app-cache" }, // or: true (defaults to "rnr-cache")
  fetcher: async (key) => {
    const res = await fetch(`/api/cache/${encodeURIComponent(key)}`);
    return res.json();
  },
});

// In one tab: invalidate everywhere
observer.invalidate({ tag: "auth" }, { broadcast: true });

// In one tab: revalidate everywhere (BroadcastChannel path supports this)
observer.revalidate("feed:*", { broadcast: true });
```

## Explanation

* If `BroadcastChannel` is available, observer uses it.
* Otherwise it falls back to a `storage` event on `localStorage` key `__rnr_cache_msg`.
* Messages contain `scope: "rnr-cache"` plus a per-instance id so the sender can ignore its own broadcast.

## Gotchas + Best Practices

> Warning
> The fallback `storage` listener only handles invalidation.

* BroadcastChannel mode:

  * ✅ invalidate
  * ✅ revalidate
* `localStorage` storage-event fallback:

  * ✅ invalidate
  * ⚠️ revalidate is **not** handled in the fallback listener

If you need cross-tab revalidation without BroadcastChannel support, implement it by:

* broadcasting invalidation + having each tab call `revalidate()` locally, or
* adding your own storage-event handler.

---

# **10. Recipe: Persistence For Fast Reload (Local Storage Snapshot)**

## Scenario

You want the cache to survive reloads for “instant warm start”.

## What the Module Does (Code-Truth)

The module contains a built-in persistence writer (`persistNow()` + `schedulePersist()`), but in this version it is only triggered from the **revalidate() → refresh** path.

That means:

* ✅ If you enable `persist` and you use `revalidate()`, refreshed values may be persisted.
* ⚠️ Plain `cache.set()` does not automatically schedule persistence in this file as provided.

So here are two production patterns:

---

## Pattern A — Use `persist: true` for “persist refreshed data” (SWR-oriented)

```js
const observer = createCacheObserver(cache, {
  persist: { key: "my-cache", throttleMs: 500 },
  fetcher: async (key) => (await fetch(`/api/cache/${key}`)).json(),
});

// Revalidations will schedule persistence (best-effort)
observer.revalidate("feed:*");
```

### Gotcha

If your app never calls `revalidate()`, persistence may never run.

---

## Pattern B — App-Level Persistence Plugin (Persist on write events)

```js
import { stableStringify } from "./helpers.js";

function persistSnapshot(cache, storageKey = "my-cache") {
  // This mirrors the module’s approach: dump a best-effort object
  const dump = {};
  const map = cache._raw instanceof Map ? cache._raw : null;
  if (!map) return;

  for (const [k, rec] of map.entries()) {
    dump[k] = rec && rec.v !== undefined ? rec.v : rec;
  }

  localStorage.setItem(storageKey, stableStringify(dump));
}

const observer = createCacheObserver(cache);

let t = 0;
observer.use({
  onEvent({ ev }) {
    // Persist on structural changes and writes
    if (!["set", "update", "evict", "clear", "invalidate"].includes(ev)) return;

    clearTimeout(t);
    t = setTimeout(() => persistSnapshot(cache, "my-cache"), 250);
  },
});
```

### Gotcha

This writes in response to observer events (which are scheduled). If you need synchronous guarantees, persist directly in your cache wrapper instead of via observer events.

---

# **11. Recipe: Pause/Resume During Hydration Or Bulk Warmup**

## Scenario

During hydration or initial boot, you may write hundreds of keys. You want to avoid a storm of observer events.

## Code

```js
const cache = createMapCache();
const observer = createCacheObserver(cache);

observer.pause();

for (let i = 0; i < 1000; i++) {
  cache.set(`boot:${i}`, { ok: true });
}

observer.resume();

// After resume, new operations are observed.
// Writes that happened while paused did NOT enqueue observer updates/events.
```

## Explanation

* `pause()` makes `enqueue()` return immediately.
* Cache mutations still happen (writes go to the underlying cache), but:

  * no signal updates are queued
  * no events are emitted
  * no pattern observers are updated

## Gotchas + Best Practices

> Warning
> `pause()` is a “mute switch”, not a buffer.

* The observer does **not** replay missed events on resume.
* Best use of `pause()`:

  * pause before observers are mounted
  * warm cache
  * resume
  * then create `observe(...)` handles so initial signal values are read from `cache.get()` once

---

# **12. Recipe: Devtools Logging + Metrics Overlay (Plugin Bus)**

## Scenario

You want centralized instrumentation:

* log events (`hit`, `miss`, `set`, `update`, `evict`, `clear`, `invalidate`, `revalidate`, `refresh`, `expire`, `persist`, `error`)
* collect metrics and timing buckets (the module’s internal histograms)

## Code

```js
const observer = createCacheObserver(cache, { debug: true });

const stop = observer.use({
  onEvent({ ev, payload }) {
    // Called asynchronously by the observer scheduler
    console.log(`[cache:${ev}]`, payload);
  },

  onMetric({ counts, ev, dt }) {
    // counts: event -> count
    // ev: last event name
    // dt: time spent in the queued metric measurement
    if (counts.miss && counts.miss % 10 === 0) {
      console.log("misses so far:", counts.miss, "last dt(ms):", dt);
    }
  },

  onError(err) {
    console.error("observer internal error:", err);
  },
});

// later:
stop();
```

## Explanation

* The observer’s internal bus is a tiny “plugin bus”:

  * `observer.use(plugin)` registers an object
  * hooks are called safely (errors are swallowed internally)

## Gotchas + Best Practices

* Plugin hooks should be lightweight; they run inside the observer’s cooperative drain loop.
* If you need to render a UI overlay, do the DOM work on `requestAnimationFrame` or batch updates.

---

# **13. Recipe: Derived State With `select()` (Cache → ViewModel)**

## Scenario

You want a signal computed from multiple keys, but you don’t want to manually wire many `observe()` calls.

## Code

```js
import { effect } from "./effect-shim.js";

const fullName = observer.select(
  (get) => {
    const user = get("user:42");
    if (!user) return "Anonymous";
    return `${user.first} ${user.last}`;
  },
  ["user:42"], // deps (important!)
  {
    lane: "normal",
    structural: false,
  }
);

effect(() => {
  console.log("fullName:", fullName());
});
```

## Explanation

* `select(selector, deps, opts)` builds an output signal.
* It wires effects against input signals derived from `deps`.
* When an input changes, it enqueues `compute()` on the chosen lane.

## Gotchas + Best Practices

> Warning
> If you omit `deps`, `select()` will not automatically track `get()` reads.

When `deps` is missing, the module falls back to recomputing only on `version()` changes (which bump on `clear()` / structural changes). For dynamic selectors, always pass explicit deps.

Also consider equality:

* default is strict `===`
* `structural: true` uses `stableStringify(a) === stableStringify(b)` (more expensive; best for small objects)
* or pass `opts.equals(a,b)` for an app-tuned comparator

---

# **14. Summary**

You now have production patterns for:

* Single-key observation
* Namespace/pattern observation (prefix + glob)
* Tags + tag invalidation
* Miss-driven fetch (SDSPA fallback)
* SWR refresh via `revalidate()`
* Navigation-driven invalidation (SPA integration)
* Cross-tab invalidation/revalidation
* Persistence strategies (including code-truth limitations)
* Pause/resume for hydration and warmup
* Devtools-grade plugins and metrics
* Derived view models via `select()`

---

Reply: **“Begin Chapter 8”** to continue.

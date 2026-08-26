# **RawNode Reactive Cache Observer — `cache-observer.js` Documentation**

## **CHAPTER 4 — Quick Start: Observe, Watch, and Revalidate Cache Keys**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What You’ll Build in This Chapter**

By the end of this chapter, you’ll have a working “observable cache” that can:

* Emit cache lifecycle events (`set`, `update`, `hit`, `miss`, `evict`, …)
* Provide **per-key reactive signals** you can consume from RawNode Reactive
* Observe **patterns** (glob/prefix/tag/predicate) as a live `{ [key]: value }` map
* Derive computed state across multiple cache keys via `select()`
* Optionally revalidate cached entries using a **stale-while-revalidate** fetcher (`revalidate()`)

✅ Confirmed: everything here is directly supported by the module’s public surface:

* `createCacheObserver(cache, opts?)`
* `createObserverBus()` (used internally, also exported)

---

# **2. Minimal “Cache Contract” (What Your Cache Must Provide)**

`createCacheObserver(cache)` is designed to be cache-implementation-agnostic.

### **2.1 Required methods**

Your cache **must** implement:

* `cache.get(key)`
* `cache.set(key, value, ttl?, swr?)`

If not, the observer throws:

> `Error("[cache-observer] cache with get/set required")`

✅ Confirmed.

---

### **2.2 Optional methods (strongly recommended)**

These unlock more accurate behavior:

| Method / Field                 | Why it matters                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------- |
| `cache.has(key)`               | Lets the observer classify `set` vs `update` reliably.                                      |
| `cache.del(key)`               | Enables eviction tracking + key-signal cleanup behavior.                                    |
| `cache.clear()`                | Enables global reset + version bump + observer reset.                                       |
| `cache.invalidate(matcher)`    | Enables `observer.invalidate(...)` to work natively.                                        |
| `cache.info(key)`              | Enables TTL-aware `expire` detection on `get()`.                                            |
| `cache._raw` (ideally a `Map`) | Enables fast key scans for glob/prefix observers + revalidate + (experimental) persistence. |

✅ Confirmed: the observer checks for these and uses them when present.

---

### **2.3 Important semantic gotcha: “nullish means miss”**

The observer treats a cache read as a **hit** only when:

* `value != null` (so **not** `null` and **not** `undefined`)

If your cache stores `undefined` or `null` as “real values”, they will be treated as misses.

✅ Confirmed.

> Tip: Prefer storing an explicit sentinel like `{ ok:false }` instead of `undefined` if you need “cached nothing”.

---

# **3. Step 1 — Create a Minimal Cache (Copy/Paste Runnable)**

Below is a small `Map`-based cache that supports:

* `get / set / has / del / clear`
* TTL expiration via `info()` (so the observer can emit `expire`)

```js
// minimal-cache.js
export function createMapCache() {
  const _raw = new Map(); // key -> { v, t0, ttl, swr }

  return {
    _raw,

    get(key) {
      const rec = _raw.get(key);
      if (!rec) return undefined;

      // TTL expiration (hard-expire)
      if (rec.ttl > 0 && (Date.now() - rec.t0) >= rec.ttl) {
        _raw.delete(key);
        return undefined;
      }

      return rec.v;
    },

    set(key, value, ttl = 0, swr = 0) {
      _raw.set(key, {
        v: value,
        t0: Date.now(),
        ttl: ttl | 0,
        swr: swr | 0,
      });
      return value;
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

    info(key) {
      const rec = _raw.get(key);
      if (!rec) return null;
      return { ttl: rec.ttl, age: Date.now() - rec.t0 };
    },

    // Optional: a "native" invalidate that calls `this.del(...)`
    // (IMPORTANT: call `this.del` so the observer's instrumentation runs.)
    invalidate(matcher) {
      const keys = Array.from(_raw.keys());

      const toGlobRe = (glob) =>
        new RegExp(
          "^" +
            String(glob)
              .replace(/[.+^${}()|[\]\\]/g, "\\$&")
              .replace(/\*/g, ".*?") +
            "$"
        );

      const isFn = typeof matcher === "function";
      const re = typeof matcher === "string" ? toGlobRe(matcher) : null;

      for (const k of keys) {
        const ok =
          matcher == null
            ? true
            : isFn
              ? !!matcher(k)
              : re
                ? re.test(k)
                : String(k) === String(matcher);

        if (ok) this.del(k);
      }
    },
  };
}
```

✅ Confirmed: this satisfies the observer’s required contract and fits its `_raw` expectations.

---

# **4. Step 2 — Create the Observer + Subscribe to Events**

The observer **monkey-patches your cache instance** by replacing:

* `cache.get`
* `cache.set`
* `cache.del` (if present)
* `cache.clear` (if present)
* `cache.invalidate` (if present)

✅ Confirmed.

> Warning: Because this is monkey-patching, treat the observer as owning the cache instance’s method surface. Don’t “swap back” methods later unless you know exactly what you’re doing.

### **4.1 Minimal “log everything important” wiring**

```js
// quick-start.js
import { createCacheObserver } from "./cache-observer.js";
import { createMapCache } from "./minimal-cache.js";

const cache = createMapCache();

const observer = createCacheObserver(cache, {
  emitHits: true,        // default true
  schedule: "microtask", // default (derived from helpers policy)
  budgetMs: 7,           // default (clamped 1..50)
});

const offSet = observer.on("set", (p) => console.log("[set]", p.key, p.value));
const offUpdate = observer.on("update", (p) => console.log("[update]", p.key, { prev: p.prev, next: p.value }));
const offEvict = observer.on("evict", (p) => console.log("[evict]", p.key, p.prev));
const offMiss = observer.misses((p) => console.log("[miss]", p.key));

// Use the cache normally:
cache.set("user:1", { id: 1, name: "Ada" });
cache.get("user:1");    // hit (coalesced low-priority)
cache.get("user:404");  // miss
cache.set("user:1", { id: 1, name: "Ada Lovelace" }); // update
cache.del("user:1");    // evict

// Event handlers are scheduled (not always synchronous).
await observer.flush();

// Cleanup listeners when done:
offSet();
offUpdate();
offEvict();
offMiss();
```

✅ Confirmed behaviors in this example:

* `set` vs `update` is decided using `cache.has()` if present (else internal “seenKeys” heuristics).
* `hit` / `miss` are emitted on reads through the **instrumented** `cache.get`.
* `flush()` ensures scheduled handlers have been drained.

---

### **4.2 Why do I need `flush()` sometimes?**

Internally, the observer schedules work into **priority lanes**:

* High (0): structural/important events (`set` for new keys, `evict`, `clear`, `invalidate`, `revalidate`)
* Normal (1): routine updates
* Low (2): noisy events like `hit`/`miss` (coalesced)

✅ Confirmed: event handlers are enqueued and drained cooperatively under a time budget, not necessarily executed inline.

> Tip: In tests, always `await observer.flush()` before asserting on emitted events.

---

# **5. Step 3 — Observe Values Reactively**

The observer gives you two “reactive” ways to track changes:

1. **Key-level signal** via `observe("some:key")`
2. **Callback subscription** via `watch("some:key", cb)`

---

## **5.1 Observe an exact key (returns a signal)**

```js
import { createCacheObserver } from "./cache-observer.js";
import { effect } from "./effect-shim.js";
import { createMapCache } from "./minimal-cache.js";

const cache = createMapCache();
const observer = createCacheObserver(cache);

const h = observer.observe("user:1"); // exact key
const userSig = h.value;             // signal-like getter

const stopEffect = effect(() => {
  console.log("user:1 =", userSig());
});

cache.set("user:1", { id: 1, name: "Ada" });
cache.set("user:1", { id: 1, name: "Ada Lovelace" });

await observer.flush();

stopEffect();
h.stop();
```

✅ Confirmed:

* `observe("exact:key")` returns `{ value: signal, stop() }`
* The signal updates when the key is set/updated/evicted/cleared.

> Warning: `h.stop()` only updates observer listener bookkeeping; it does **not** automatically dispose external effects you created. Always stop your effects/subscriptions too.

---

## **5.2 Watch a key (callback-style)**

`watch()` is the most direct way to do “cache value changed” handling.

```js
const off = observer.watch("user:1", (next, prev, meta) => {
  console.log("watch:", meta.key, { prev, next });
});

cache.set("user:1", { id: 1, name: "Ada" });
cache.set("user:1", { id: 1, name: "Ada Lovelace" });

await observer.flush();
off();
```

✅ Confirmed:

* `watch(key, cb, opts?)` wires to the key’s internal signal and schedules callback execution.
* `cb(next, prev, { key })` is protected; errors emit an internal `"error"` event.

> Note: Whether a watch callback fires immediately on subscription depends on the underlying signal’s `.subscribe()` semantics. The observer itself does **not** force an initial call.

---

# **6. Step 4 — Observe Patterns (Glob / Prefix / Predicate / Tag)**

Pattern observers return a **signal of an object**:

* `Signal<Record<string, any>>`

Where keys are cache keys and values are cache values.

✅ Confirmed.

---

## **6.1 Glob observe (`*` wildcard)**

```js
const users = observer.observe("user:*"); // glob
const stop = effect(() => {
  console.log("users snapshot:", users.value());
});

cache.set("user:1", { id: 1 });
cache.set("user:2", { id: 2 });
cache.set("post:9", { id: 9 });

await observer.flush();
stop();
users.stop();
```

✅ Confirmed:

* Globs support `*` only.
* The returned object is replaced via `Object.assign({}, cur, { [k]: v })` updates.

> Warning: Pattern observers do an **initial fill scan** by iterating keys and calling `cache.get(k)`. If `emitHits` is enabled, those reads will contribute to hit metrics/events.

---

## **6.2 Prefix observe (namespace style)**

A string ending in `:` is treated as a prefix matcher.

```js
const userNs = observer.observe("user:"); // prefix
```

✅ Confirmed.

> Note: Although the source has a `str.endsWith("*")` branch, strings containing `*` are handled earlier by the glob path. In practice, prefix observe is primarily `"...:"`.

---

## **6.3 Predicate observe (custom matcher)**

Predicate receives `{ key, value }` and must return truthy.

```js
const bigItems = observer.observe(({ key, value }) => {
  return key.startsWith("item:") && value && value.size > 100;
});

cache.set("item:1", { size: 50 });
cache.set("item:2", { size: 200 });

await observer.flush();
console.log(bigItems.value()); // { "item:2": { size: 200 } }

bigItems.stop();
```

✅ Confirmed.

---

## **6.4 Tag observe (`{ tag: "..." }`)**

Tags are indexed only when values include:

* `value.__tags` as an array

```js
cache.set("post:1", { id: 1, title: "Hello", __tags: ["posts", "featured"] });
cache.set("post:2", { id: 2, title: "World", __tags: ["posts"] });

const posts = observer.observe({ tag: "posts" });

await observer.flush();
console.log(posts.value()); // { "post:1": ..., "post:2": ... }

posts.stop();
```

✅ Confirmed.

> Warning: Tag membership is built from `set()` calls that include `__tags`. If you had taggable values already present *before* creating the observer, the tag index won’t be reconstructed from `_raw` automatically.

> Warning: Tag updates are append-only per key in the current implementation: if you change `__tags` on an existing key, old tag memberships are not removed until eviction/clear. Design accordingly.

---

# **7. Step 5 — Derive Computed State Across Cache Keys (`select`)**

`select(selector, deps?, opts?)` gives you a derived signal.

Conceptually:

* You provide a `selector(get)` function
* The observer ensures `selector` is re-run when dependencies change

✅ Confirmed.

---

## **7.1 Derive a combined object (explicit deps)**

```js
const userAndSettings = observer.select(
  (get) => ({
    user: get("user:1"),
    settings: get("settings"),
  }),
  ["user:1", "settings"] // deps: exact keys
);

effect(() => {
  console.log("combined =", userAndSettings());
});

cache.set("user:1", { id: 1, name: "Ada" });
cache.set("settings", { theme: "dark" });

await observer.flush();
```

✅ Confirmed:

* With explicit deps, the observer wires effects to those per-key signals.
* The selector uses `get(key)` which reads the internal signal if present, else falls back to `cache.get(key)`.

> Tip: Use explicit deps whenever you can. It’s cheaper and more precise than structural fallback.

---

## **7.2 Structural comparison (avoid redundant updates)**

By default, `select()` uses `===` to decide whether to set the output signal.

If you want a “deep-ish” comparison:

```js
const derived = observer.select(
  (get) => ({ user: get("user:1") }),
  ["user:1"],
  { structural: true } // compares stableStringify(a) === stableStringify(b)
);
```

✅ Confirmed.

> Warning: `structural: true` uses stable JSON stringification under the hood. It’s convenient, but not free.

---

## **7.3 Fallback mode (no deps)**

If you don’t pass deps, `select()` re-runs on “structural cache changes” only.

In the current source, that means it re-runs when the observer bumps its internal `version` signal — which happens on `cache.clear()`.

✅ Confirmed.

---

# **8. Step 6 — Stale-While-Revalidate (`revalidate`)**

To enable `revalidate()`, you must provide:

* `opts.fetcher: (key, prev, meta, signal) => Promise<any>`

✅ Confirmed: if `fetcher` is not a function, `revalidate()` is a no-op.

---

## **8.1 Minimal fetcher example**

```js
const observer = createCacheObserver(cache, {
  fetcher: async (key, prev, meta, signal) => {
    // prev: previous cached value (may be undefined)
    // meta: { age: cache.info(key) || null } (best-effort)
    const res = await fetch(`/api/cache/${encodeURIComponent(key)}`, { signal });
    if (!res.ok) throw new Error(`Fetch failed for ${key}`);
    return res.json();
  },
});

observer.on("refresh", ({ key, value }) => {
  console.log("[refresh]", key, value);
});

// Revalidate a glob:
await observer.revalidate("user:*");
```

✅ Confirmed events during revalidation:

* `"revalidate"` emitted per key before fetching
* Then `cache.set(key, value)` happens (so `"set"`/`"update"` also fires)
* Then `"refresh"` is emitted with the new value

> Warning: In the current implementation, `revalidate()` schedules async fetches but does **not** await all of them before resolving. If you need to know when updates land, listen for `"refresh"` or watch the relevant keys.

---

## **8.2 Singleflight behavior**

If a key is already in-flight, `revalidate()` skips starting a second fetch for that key.

✅ Confirmed: `inFlight.has(key)` short-circuits.

---

# **9. Quick Start Gotchas & Best Practices**

### **9.1 “My event handler didn’t run immediately”**

✅ Confirmed: handlers are scheduled through internal queues.

**Fix:** use `await observer.flush()` in tests or after bursts of operations.

---

### **9.2 “I enabled `persist`, but nothing is being saved”**

✅ Confirmed (current source behavior): persistence is only scheduled after `revalidate()` refreshes a key.

**Best practice:** treat `persist` as 🧪 optional/experimental in vNext until persistence triggers are expanded (e.g., on set/del/clear).

---

### **9.3 “Tag observers don’t see pre-existing taggable values”**

✅ Confirmed: tag membership is built from `value.__tags` during `cache.set()` calls.

**Best practice:** create the observer early, or re-set values so tags are indexed.

---

### **9.4 “My tag-based invalidation behaves oddly after updating tags”**

✅ Confirmed: tag index does not remove old tag memberships on update.

**Best practice:** treat tags as additive metadata per key, or evict + set when changing tags.

---

# **10. Summary**

In this chapter, you learned how to:

* Wrap any cache in an observable layer with `createCacheObserver()`
* Subscribe to cache lifecycle events with `on()` and `misses()`
* Observe:

  * exact keys (`observe("k")`)
  * globs (`observe("user:*")`)
  * prefixes (`observe("user:")`)
  * predicates (`observe(fn)`)
  * tags (`observe({ tag })`)
* Derive computed state with `select()`
* Enable SWR workflows with `fetcher` + `revalidate()`

---

Reply: **“Begin Chapter 5”** to continue.

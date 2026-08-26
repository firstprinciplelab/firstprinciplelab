# **RawNode Reactive — `create-cache.js` Documentation**

## **CHAPTER 12 — FAQ**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. FAQ Overview**

This chapter answers the questions that come up most often when teams adopt **RawNode Reactive’s advanced cache factory** (`createCache`) in real applications.

Each answer is grounded in the module’s actual runtime behavior:

* **✅ Confirmed** → behavior is explicitly implemented in `create-cache.js` (and its direct delegation to `reactive-map.js` / `offline-queue.js`)
* **⚠️ Needs verification** → the code hints at a feature, but the module itself doesn’t fully implement it (or it depends on an external integration not shown here)
* **🧪 Experimental / optional** → behavior exists but is intentionally “pluggable” and depends on optional configuration

---

# **2. Questions & Answers**

## **Q1 — Is `createCache()` safe to use during SSR?**

✅ **Confirmed (with feature degradation).**

`createCache()` is written with **environment guards**:

* It only attaches `visibilitychange`, `focus`, and `online` listeners if `addEventListener` exists.
* It reads `document.visibilityState` only inside those listeners.
* It creates an Offline Queue only if `opts.offline.queue === true`, and that queue itself guards storage adapters.

However, some features will effectively become **no-ops** on the server:

* **Persistence** requires browser storage (`localStorage` or `indexedDB` in the lower layer).
* **Cross-tab broadcast** only works when `BroadcastChannel` exists (usually browser).

> Note
> SSR is typically used for **snapshotting + hydration**. For that flow, focus on `serialize()` and `hydrate()` (see Q11).

---

## **Q2 — What’s the difference between `get(key)` and `peek(key)`?**

✅ **Confirmed.**

### `cache.get(key)`

* Delegates to `rx.get(key)` (ReactiveMap).
* **Touches LRU recency** (because `ReactiveMap.get()` promotes to MRU).
* Increments **hits** when value is found.
* Triggers plugin hook `onHit({ key, value })` when value exists.
* Returns the value or `undefined`.

### `cache.peek(key)`

* Reads the per-key signal directly: `rx.select(key)()`.
* **Does not** touch LRU recency.
* **Does not** increment `hits/misses`.
* Returns the current value (or `undefined`).

```js
import createCache from "./create-cache.js";

const cache = createCache({ ttl: 10_000 });

cache.set("user:1", { id: 1 });

cache.get("user:1");  // ✅ promotes in LRU + counts as a hit
cache.peek("user:1"); // ✅ no LRU touch, no hit/miss accounting
```

> Tip
> Use `peek()` for “read-only inspection” (debug overlays, conditional checks) where you don’t want to bias the cache’s eviction order.

---

## **Q3 — Will `get()` return stale data during the SWR window?**

✅ **Confirmed.**

When `swr > 0`, the underlying `ReactiveMap` supports **stale-while-revalidate**:

* If an entry is past `ttl` but still within `ttl + swr`,

  * `rx.get(key)` returns the **stale value**
  * and **schedules background revalidation** *if a fetcher is bound for that key*.

So `cache.get(key)` will return that stale value (not `undefined`).

> Note
> Stale hits still count as **hits** in this module (because it sees a non-`undefined` return from `rx.get()`).

---

## **Q4 — How do I make SWR revalidation actually happen?**

✅ **Confirmed**, but there’s an important nuance.

SWR revalidation requires a fetcher bound in the underlying `ReactiveMap` (`rx.bindFetcher(key, fetcher)`).

In **this module**, there are two practical ways:

### **A) Use `cache.resource(fetcher, { key })` (recommended)**

This binds the fetcher persistently for that key.

```js
const cache = createCache({ ttl: 5_000, swr: 20_000 });

const userRes = cache.resource(
  (signal) => fetch("/api/user/1", { signal }).then(r => r.json()),
  { key: "user:1" }
);

// First read throws a Promise (Suspense-style)
try {
  console.log(userRes.read());
} catch (p) {
  p.then(() => console.log("Loaded:", userRes.read()));
}
```

### **B) Use `cache.prefetch(key, fetcher)` (short-lived binding)**

`prefetch()` temporarily binds the fetcher and **unbinds after the fetch completes**.

```js
await cache.prefetch("user:1", (signal) =>
  fetch("/api/user/1", { signal }).then(r => r.json())
);
```

⚠️ **Needs verification (comment vs code):**
`prefetch()` contains a comment suggesting it may “reuse a previously bound fetcher”, but the implementation does **not** do that. If you call `prefetch(key)` without a fetcher, it rejects with `Error("no_fetcher")` (see Q10).

---

## **Q5 — What’s the difference between `cache.resource()` and `reactive-map`’s `resource()`?**

✅ **Confirmed.**

RawNode has **two resource layers**:

### `reactive-map.js` → `resource(fetcher, { key, ttl, swr, map })`

* Returns `{ data, error, status, refresh }`
* Status values: `'idle'|'loading'|'ready'|'error'|'refreshing'`

### `create-cache.js` → `cache.resource(fetcher, cfg)`

* Returns a richer handle:

  * `data()` signal (same underlying storage)
  * `error()`, `status()`
  * `refreshedAt()`, `expiresAt()`, `isStale()`
  * `read()` (Suspense-style Promise throw)
  * `refresh()`, `cancel()`
  * `mutate()` (hooks into cache’s optimistic mutation)
  * `subscribe(cb)` convenience

Status values here: `'idle'|'loading'|'success'|'error'|'refreshing'`

> Tip
> Prefer `cache.resource()` when you want **Suspense-style reads**, cache-integrated optimistic mutation, and richer metadata signals.

---

## **Q6 — Can I invalidate by tag?**

✅ **Confirmed.**

`cache.invalidate(arg)` delegates to `rx.invalidate(arg)`.

In `ReactiveMap.invalidate()`:

* If `arg` is a **string** and matches a tag, it invalidates all entries under that tag.
* If `arg` is a **key**, it invalidates that key.
* If `arg` is a **predicate function**, it invalidates keys for which the predicate returns `true`.

```js
const cache = createCache();

cache.set("post:1", { id: 1 }, { tags: ["posts"] });
cache.set("post:2", { id: 2 }, { tags: ["posts"] });

cache.invalidate("posts"); // ✅ invalidates all tagged entries
```

> Note
> Invalidation marks entries so the next access can trigger revalidation *if a fetcher is bound*.

---

## **Q7 — What does `clear("expired")` vs `clear("stale")` actually do?**

✅ **Confirmed.**

This module keeps its own `meta` Map keyed by the **hashed key** and uses it to implement selective clears:

### `clear("expired")`

Deletes entries where:

* `expiresAt` is set
* and `now > expiresAt`

### `clear("stale")`

Deletes entries where:

* `expiresAt` is set
* `staleUntil` is set
* `now > expiresAt` **and** `now <= staleUntil`

That means `"stale"` targets entries that are **past TTL but still within the SWR grace window**.

```js
cache.clear("expired"); // hard-expired keys only
cache.clear("stale");   // stale-but-servable SWR keys
cache.clear("all");     // everything (also clears meta + bytes)
```

---

## **Q8 — What does `dedupeInterval` dedupe?**

✅ **Confirmed.**

`dedupeInterval` only affects `cache.prefetch()`:

* Prefetch stores an in-flight Promise in an internal `dedupe` Map keyed by `hash(key)`.
* If a second prefetch happens for the same key within `dedupeInterval` milliseconds:

  * it returns the same Promise instead of starting a new fetch.

```js
const cache = createCache({ dedupeInterval: 500 });

const p1 = cache.prefetch("user:1", () => fetch("/api/user/1").then(r => r.json()));
const p2 = cache.prefetch("user:1", () => fetch("/api/user/1").then(r => r.json()));

console.log(p1 === p2); // ✅ true (within dedupe window)
```

> Note
> `dedupeInterval` does **not** dedupe:
>
> * `resource.refresh()`
> * `mutate()`
> * `set()`/`update()` operations
>   Those flows have their own concurrency semantics.

---

## **Q9 — Is `maxBytes` real memory usage?**

✅ **Confirmed (it’s an estimate).**

The cache tracks a `bytes` signal and estimates size using `sizeOf(value)`:

* Strings → `length`
* ArrayBuffer-like → `byteLength`
* Objects → `JSON.stringify(obj).length` (best-effort, try/catch protected)

So `maxBytes` is a **soft budget**, not a precise heap measurement.

If the estimate exceeds `maxBytes`, the cache evicts from **oldest → newest** using `rx.keys()()` order (which is LRU order in `ReactiveMap`).

> Tip
> Use `maxBytes` as a “don’t let this grow unbounded” guard, not as an exact memory quota.

---

## **Q10 — What happens if I call `prefetch(key)` without a fetcher?**

✅ **Confirmed.** It rejects.

Even though a comment suggests it “may reuse a previously bound fetcher”, the code does:

```js
(fetcher || (() => Promise.reject(new Error("no_fetcher"))))(ac.signal)
```

So:

```js
cache.prefetch("user:1")
  .catch(e => console.log(e.message)); // ✅ "no_fetcher"
```

⚠️ **Needs verification:**
If you need “reuse a known fetcher”, that would require additional functionality not provided by this module’s public surface.

---

## **Q11 — How do `serialize()` and `hydrate()` work for SSR?**

✅ **Confirmed.**

### `cache.serialize({ filter }?) → { v, entries }`

* Calls `rx.toJSON()` (ReactiveMap snapshot)
* Optionally filters entries before returning

### `cache.hydrate(snapshot)`

* Calls `rx.fromJSON({ version: snap.v, entries: snap.entries }, { sliced: true })`
* “Sliced” restore means it’s designed to avoid long blocking work.

**Important constraint (primitive keys):**

The underlying `ReactiveMap.toJSON()` persists only **primitive keys**. For non-primitive keys, it stores `primKey = undefined` and relies on the entry hash (`meta.h`) for restoration. That means the restored key becomes a hash-like string, not your original object reference.

> Warning
> If you want SSR snapshots to round-trip cleanly, use **string/number keys** (URLs, IDs, stable cache keys). Avoid object keys for persisted/serialized entries.

Minimal SSR pattern:

```js
// server
const snap = cache.serialize();
const html = `
  <script>
    window.__CACHE_SNAPSHOT__ = ${JSON.stringify(snap)};
  </script>
`;

// client (before components read the cache)
cache.hydrate(window.__CACHE_SNAPSHOT__);
```

---

## **Q12 — How do I subscribe to cache changes?**

✅ **Confirmed.** You have two layers of subscriptions.

### A) `cache.subscribe(pattern, cb)`

Pattern can be:

* an exact key
* a glob string (`"user:*"`)
* a predicate `(key, value) => boolean`

Callback receives events like:

* `{ type: "set" | "update" | "delete" | "revalidate" | "miss", key, value?, prev?, reason? }`

```js
const off = cache.subscribe("user:*", (ev) => {
  console.log("cache event:", ev.type, ev.key);
});

// later
off();
```

### B) `resource.subscribe(cb)`

Per-resource subscription emits:

* `{ data, error, status }` style snapshots
* only for the resource key

Use this when you care about *resource lifecycle state*, not raw cache events.

---

## **Q13 — What does `cache.select(key)` return?**

✅ **Confirmed.**

`cache.select(key)` returns the underlying per-key **signal** from `ReactiveMap`:

* `const sig = cache.select("x")`
* `sig()` reads current value
* (value updates reactively when the key changes)

```js
const cache = createCache();

const userSig = cache.select("user:1");

console.log(userSig()); // undefined

cache.set("user:1", { id: 1 });
console.log(userSig()); // { id: 1 }
```

> Tip
> `select()` is the cleanest way to “wire the cache into fine-grained reactivity” without using `resource()`.

---

## **Q14 — Does `broadcast: true` sync across tabs without `BroadcastChannel`?**

✅ **Confirmed (it requires BroadcastChannel).**

Even though some comments mention “BroadcastChannel/localStorage events”, the underlying `ReactiveMap` cross-tab path is implemented via **BroadcastChannel only**.

So:

* If the environment has `BroadcastChannel`, cross-tab sync can work.
* If it doesn’t, `crossTab` is effectively disabled.

> Note
> Persistence (`localStorage`/`idb`) is separate from cross-tab sync.
> You can persist without broadcast, but tabs won’t be notified in real time.

---

## **Q15 — Does `mutate()` really support offline retries automatically?**

🧪 **Optional / integration-dependent.**

✅ **Confirmed behaviors inside this module:**

* `mutate(key, updater, metaOpt)` always applies the optimistic value immediately.
* If `metaOpt.remote` exists, it attempts the remote call.
* If `opts.offline.queue === true`, it enqueues a **custom offline job** describing the mutation intent.

⚠️ **Needs verification (external integration required):**

* The queued job is `kind: "custom"`, which implies **your application must provide an Offline Queue custom dispatcher/plugin** (else it cannot “replay” the network mutation).
* This module does not install such a dispatcher by itself.

Practical guidance:

* If you want real offline replay, implement a custom Offline Queue dispatcher that recognizes payloads like `{ type: "cache:mutate", ... }` and performs the appropriate network call when back online.

---

# **3. Summary**

In practice, most “gotchas” with this cache come down to three things:

1. **SWR needs a bound fetcher** → use `cache.resource()` for persistent SWR behavior.
2. **SSR snapshots prefer primitive keys** → object keys do not round-trip as original references.
3. **Offline mutation replay is pluggable** → enqueueing is built-in, dispatching is app-defined.

---

Reply: **“Begin Chapter 13”** to continue.

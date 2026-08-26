# **RawNode Reactive — `create-cache.js` Documentation**

## **CHAPTER 9 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Debugging Surfaces (What You Can Observe, Reliably)**

`createCache()` is designed to be observable without requiring devtools integrations or private internals. Debugging is built around four “surfaces”:

1. **Reactive stats signals** (`cache.stats.*`)
2. **A live policy snapshot** (`cache.policy.value`)
3. **An event stream** (`cache.subscribe(pattern, cb)`)
4. **A plugin hook bus** (`plugins[]` → `onHit/onMiss/onFetchStart/...`)

These surfaces are **✅ Confirmed** by the module’s public return value and the internal event wiring.

---

## **1.1 Reactive stats signals (`cache.stats`) ✅ Confirmed**

`cache.stats` is an object of **signals** (callable getters with `.set()`), so you can read them in plain JS or inside reactive effects.

**Available counters / gauges:**

* `hits()` — incremented when `get()` returns a defined value
* `misses()` — incremented on reactive-map “miss” events
* `sets()` — incremented on reactive-map “set” events
* `updates()` — incremented on reactive-map “update” events
* `evictions()` — incremented when reactive-map emits “delete” (covers LRU evict + explicit delete + clear deletions)
* `expirations()` — incremented when reactive-map emits “expire”
* `revalidations()` — incremented when reactive-map emits “revalidate”
* `inflight()` — incremented/decremented around `prefetch()` and `resource().refresh()/read()`
* `bytes()` — **estimated** bytes tracked by this module (see §5.3)
* `persistReads()`, `persistWrites()` — **⚠️ Needs verification for usefulness** (declared, but currently not meaningfully incremented by this module)

> Note
> `persistReads/persistWrites` exist as signals, but this module does not currently increment them in a way that reflects real persistence I/O. Treat them as placeholders unless you add your own instrumentation via plugins.

**Practical debug pattern:**

```js
import { createCache } from "./create-cache.js";

const cache = createCache();

console.log("hits:", cache.stats.hits());
console.log("misses:", cache.stats.misses());
console.log("inflight:", cache.stats.inflight());
console.log("bytes (estimate):", cache.stats.bytes());
```

---

## **1.2 Live policy view (`cache.policy.value`) ✅ Confirmed**

`cache.policy.value` is a **signal** containing a *snapshot* of the effective policy:

* `ttl`, `swr`, `dedupeInterval`
* `schedule: { mode, sliceMs }`
* `maxSize`, `maxBytes`
* `persist`, `broadcast`

```js
const cache = createCache({ ttl: 1000, swr: 2000, maxSize: 500 });

console.log(cache.policy.value());
/*
{
  ttl: 1000,
  swr: 2000,
  dedupeInterval: 200,
  schedule: { mode: "microtask", sliceMs: 7 },
  maxSize: 500,
  maxBytes: Infinity,
  persist: false,
  broadcast: false
}
*/
```

> Warning
> This is a **live view for observability**, not a supported runtime configuration API. Mutating `cache.policy.value.set(...)` will update the view signal, **but it does not reconfigure** the underlying cache behavior (the actual policy is captured at creation time).

---

## **1.3 Event stream (`cache.subscribe(pattern, cb)`) ✅ Confirmed**

This module exposes a unified event stream built on top of the underlying ReactiveMap events.

**Events delivered to your callback:**

* `{ type: "set", key, value }`
* `{ type: "update", key, value }`
* `{ type: "delete", key, prev }`
* `{ type: "revalidate", key, reason }`
* `{ type: "miss", key }`

**Patterns supported:**

* **Exact key**: `pattern = key` (matched using `keyEq`)
* **Glob string**: `pattern = "user:*"` (`*` wildcard)
* **Predicate**: `pattern = (key, value) => boolean`

Example:

```js
const cache = createCache();

// Log everything:
const off = cache.subscribe(() => true, (ev) => {
  console.log("[cache event]", ev.type, ev.key, ev);
});

// Later:
off();
```

> Tip
> If you’re debugging “why didn’t my UI update?”, prefer `subscribe()` over guessing TTL/SWR behavior. It tells you what the cache *actually* did.

---

## **1.4 Plugins (`plugins[]`) ✅ Confirmed**

Plugins are ideal when you want **structured telemetry** (timings, counters, sampling) without sprinkling logs everywhere.

**Hooks that are actually called by this module:**

* `onInit`
* `onFetchStart`
* `onFetchEnd`
* `onHit`
* `onMiss`
* `onSet`
* `onEvict`
* `onError`

**Hooks declared in typedef but not emitted here (currently):**

* `onPersistRead`, `onPersistWrite` (**🧪 Experimental / optional**—not wired by this module)

> Note
> The internal plugin bus supports returning `false`, but this module does **not** implement cancellation/veto based on return values. Hooks are observational.

---

# **2. Troubleshooting Matrix (Symptom → Cause → Fix)**

Use this table as your first stop when something “feels off”.

| Symptom                                             | Most likely cause                                                                    | Fix (fast)                                                                       | Fix (correct)                                                                                   |
| --------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `cache.get(key)` returns `undefined` unexpectedly   | TTL expired, key mismatch, or value genuinely missing                                | Check `cache.stats.misses()` and `cache.subscribe(() => true, ...)`              | Use `cache.peek(key)` / `cache.select(key)` for reactive reads and confirm key hashing strategy |
| UI doesn’t update when cache changes                | You’re reading via `get()` (non-reactive)                                            | Switch to `cache.select(key)` or `cache.peek(key)`                               | Use `cache.resource()` or `cache.subscribe()` to drive UI updates                               |
| `prefetch()` rejects with `Error("no_fetcher")`     | You called `prefetch(key)` without a `fetcher` and no fetcher is bound               | Always pass a fetcher to `prefetch(key, fetcher)`                                | Or bind a fetcher first (by calling `prefetch(key, fetcher)` once) and reuse it intentionally   |
| Many duplicate requests / “fetch storms”            | `dedupeInterval` too low or keys hash differently per call                           | Increase `dedupeInterval`                                                        | Ensure stable keys: primitives, stable hash, or consistent object shape                         |
| Data stays stale after tab focus / reconnect        | Invalidation happens, but no fetcher is bound for revalidate                         | Provide fetcher via `prefetch(key, fetcher)` or use `resource(fetcher, { key })` | Use `resource()` for SWR behavior so revalidation has something to run                          |
| `resource().read()` throws a Promise (or error)     | That is expected Suspense-style behavior                                             | Wrap `read()` in a Suspense boundary or `try/catch`                              | Prefer `resource().data()` + `resource().status()` when you don’t want thrown control flow      |
| `mutate()` rolls back unexpectedly                  | Remote failed and `rollbackOnError !== false`                                        | Temporarily log errors via `onError`                                             | Decide rollback strategy explicitly and handle failures in caller UI                            |
| Items disappear “randomly” under memory pressure    | `maxBytes` soft cap triggers eviction                                                | Observe `cache.stats.bytes()` and `cache.stats.evictions()`                      | Tune `maxBytes`, reduce payload sizes, or store lighter representations                         |
| Subscriptions don’t fire for your key               | Pattern mismatch: `keyEq` doesn’t match what you think, or hydrated keys are strings | Use predicate pattern instead                                                    | Use primitive/string keys for subscription matching, or provide custom `keyEq`                  |
| Offline queue doesn’t replay remote mutations later | This module enqueues `custom` jobs but does not provide a dispatcher                 | Treat it as experimental; don’t rely on auto-replay                              | If you need real offline replay, manage it explicitly outside the cache (see §4.4)              |

---

# **3. “Why Didn’t My UI Update?” (The #1 Cache Debug Story)**

This module has **two** ways to read data:

### **A) Non-reactive reads**

* `cache.get(key)` — LRU touch + TTL/SWR logic, **but does not track**
* Great for imperative code, not for reactive rendering

### **B) Reactive reads**

* `cache.select(key)` — returns a per-key signal (`() => value`)
* `cache.peek(key)` — reads the per-key signal without LRU touch
* Great for effects, computed values, and reactive UIs

**Minimal proof:**

```js
import { effect } from "./reactivity.js";
import { createCache } from "./create-cache.js";

const cache = createCache();

cache.set("count", 0);

// ❌ Won't rerun: get() is not tracked
effect(() => {
  console.log("get:", cache.get("count"));
});

// ✅ Will rerun: select() is tracked
const countSig = cache.select("count");
effect(() => {
  console.log("select:", countSig());
});

cache.set("count", 1);
cache.set("count", 2);
```

> Tip
> If your goal is “reactive UI”, the safest default is: **read via `select()` or `resource()`**, write via `set()` / `mutate()`.

---

# **4. Logging & Instrumentation Patterns (Copy/Paste Ready)**

## **4.1 A “log everything” debug subscriber**

```js
const cache = createCache();

const off = cache.subscribe(() => true, (ev) => {
  console.log(
    `[cache] ${ev.type}`,
    "key=", ev.key,
    "value" in ev ? ev.value : undefined,
    "prev" in ev ? ev.prev : undefined
  );
});

// Do some work...
cache.set("user:1", { id: 1, name: "Ada" });
cache.invalidate(() => true);

// Stop logging
off();
```

---

## **4.2 A plugin that measures fetch latency and hit-rate**

```js
function createCacheTelemetryPlugin() {
  let hit = 0, miss = 0;

  return {
    name: "telemetry",
    onHit()  { hit++; },
    onMiss() { miss++; },

    onFetchStart({ key, reason }) {
      console.log("[fetch:start]", { key, reason });
    },
    onFetchEnd({ key, durationMs }) {
      console.log("[fetch:end]", { key, durationMs });
    },

    onError(err, ctx) {
      console.warn("[cache:error]", err, ctx);
    },

    // Optional helper for you (not called by cache)
    report() {
      const total = hit + miss;
      const rate = total ? (hit / total) : 0;
      return { hit, miss, hitRate: rate };
    }
  };
}

const telemetry = createCacheTelemetryPlugin();
const cache = createCache({ plugins: [telemetry] });
```

> Note
> Plugin objects may include extra methods (like `report()` above). The cache will ignore unknown fields.

---

## **4.3 Surface errors consistently (`onError`)**

If you don’t pass `onError`, errors are logged with `console.error("[cache]", e)`.

To centralize error reporting:

```js
const cache = createCache({
  onError(err, ctx) {
    // ctx is best-effort and varies by phase; examples:
    // { phase: "mutate" } or { phase: "resource", key }
    console.error("[myapp cache]", ctx, err);
  }
});
```

---

## **4.4 About offline mutations (`offline.queue`) 🧪 Experimental / optional**

When `offline.queue === true`, `mutate()` **enqueues** a job of `kind: "custom"` with payload like `{ type:"cache:mutate", ... }`.

However:

* The internal queue **does not** automatically know how to “replay” that custom job into your remote API.
* Without a queue plugin/dispatcher handling custom dispatch, the queued item is effectively bookkeeping/backoff (and may simply ack when online).

**If you require guaranteed offline replay**, treat the cache’s offline queue as a building block—not the full solution:

* Keep optimistic cache state via `mutate()`
* Store a durable mutation intent separately (or via your own offline queue instance with a real dispatcher)
* Replay on reconnect explicitly

> Warning
> Do not assume “offline.queue = true” means remote calls will be replayed later automatically. The cache’s current integration is best-effort and intentionally guarded.

---

# **5. Edge Cases & Gotchas (Real Bugs You Can Avoid)**

## **5.1 `resource().read()` throwing is not an error ✅ Confirmed**

`read()` is designed for Suspense-like control flow:

* If data is missing → it throws the fetch Promise
* If status is `"error"` → it throws the stored error

If you don’t want thrown control flow, prefer:

* `resource.data()` (signal)
* `resource.status()` (signal)
* `resource.error()` (signal)

---

## **5.2 Subscription matching depends on `keyEq` and/or `String(key)` ✅ Confirmed**

* Exact-key subscriptions use `keyEq(a, b)`
* Glob subscriptions run `globToRe(glob).test(String(key))`

If you use object keys, `String(obj)` is usually `"[object Object]"`, which is useless for glob matching.

**Fix:** use predicate matching:

```js
cache.subscribe((k) => typeof k === "object" && k && k.type === "user", (ev) => {
  console.log("user-key event", ev);
});
```

Or prefer stable string keys for public-facing subscriptions (`"user:123"`).

---

## **5.3 `bytes()` is an estimate ✅ Confirmed**

The module uses `sizeOf(value)` based on:

* string length, `byteLength`, or `JSON.stringify(value).length`

That means:

* circular structures → may estimate as `0`
* large typed arrays → good (`byteLength`)
* objects with non-serializable fields → may undercount

**Debug tip:** if you rely on `maxBytes`, store values in predictable, serializable shapes.

---

# **6. Debug Checklist (Fast Path)**

When something doesn’t behave, run this checklist in order:

1. **Are you reading reactively?**

   * If you want UI updates: use `select()` / `peek()` / `resource()`, not `get()`.
2. **Are you using stable keys?**

   * Prefer primitives or stable hash strings for anything you persist/serialize.
3. **Are you seeing events?**

   * Add a temporary `subscribe(() => true, console.log)` and observe.
4. **Is SWR actually able to revalidate?**

   * SWR needs a bound fetcher (`resource()` binds automatically; `prefetch()` can bind if fetcher provided).
5. **Is dedupe hiding requests?**

   * If multiple calls return the same Promise quickly, that’s dedupe. Inspect `dedupeInterval`.
6. **Is eviction happening?**

   * Watch `evictions()` and `bytes()` if using memory caps.
7. **Are errors getting swallowed?**

   * Install `onError` and a plugin `onError` hook temporarily.

---

# **7. Summary**

In RawNode Reactive’s `create-cache.js`, debugging is meant to be straightforward:

* **Use `stats`** to confirm what the cache is doing (hits/misses/inflight/evictions).
* **Use `subscribe()`** to get a real-time event feed for behavior verification.
* **Use plugins** when you want structured telemetry (timings, counters, sampling).
* **Remember the reactive rule:** `get()` is imperative; `select()/peek()/resource()` are reactive.

---

Reply: **“Begin Chapter 10”** to continue.

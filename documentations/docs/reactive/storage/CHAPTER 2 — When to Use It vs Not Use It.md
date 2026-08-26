# **RawNode Reactive — `resources/assets/js/reactive/libs/storage.js` Documentation**

## **CHAPTER 2 — When to Use It vs Not Use It**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **2.1 What This Module Is “For” in Real Apps**

RawNode Reactive Storage is designed to be a **client-side persistence layer** that behaves like a **cache-first / resource-first storage driver**, not a general-purpose database.

It shines when you need:

* **Fast, local reads** with “best-effort durability”
* **TTL-based caching** (expire stale data without blocking the UI)
* **Large payload support** via chunking (so you can persist big snapshots)
* **Cross-tab change hints** (BroadcastChannel events) for “invalidate / refresh” flows
* A **single module** that can safely degrade to **in-memory storage** when IndexedDB is unavailable (SSR / restricted environments)

✅ Confirmed: `idbPersistence()` automatically returns a memory-backed driver when `indexedDB` is not available. 

---

# **2.2 Decision Guide: Which Driver Should You Use?**

This module exports **two conceptually different drivers**:

1. **`createIDBDriver()` (legacy back-compat)**
2. **`idbPersistence()` (modern feature-complete driver)**

## **2.2.1 Quick Decision Table**

| Need / Scenario                                        | Use This Module? | Recommended API     | Why                                                            |
| ------------------------------------------------------ | ---------------: | ------------------- | -------------------------------------------------------------- |
| Persist one snapshot map with `save/load` (older code) |            ✅ Yes | `createIDBDriver()` | Minimal surface, backwards compatible                          |
| Cache API responses with TTL                           |            ✅ Yes | `idbPersistence()`  | Built-in TTL + `sweep()` + soft-evict                          |
| Store large payloads (hundreds of KB / MB)             |            ✅ Yes | `idbPersistence()`  | Chunking (`payload.maxChunkBytes`)                             |
| Group items by tags (invalidate a category)            |            ✅ Yes | `idbPersistence()`  | Tag rows + tag scanning                                        |
| Need strict “write must succeed or throw” guarantees   |             ❌ No | —                   | Writes are best-effort; errors are typically sunk to `onError` |
| Storing secrets / highly sensitive user data           |    ⚠️ Usually no | —                   | Encryption is best-effort and may silently fail                |
| SSR persistence across requests                        |             ❌ No | —                   | SSR fallback is in-memory only                                 |

---

## **2.2.2 When `createIDBDriver()` is the right choice**

Use **`createIDBDriver()`** when you need the smallest possible persistence abstraction:

* Only **two methods**: `save(key, value)` and `load(key)`
* Values are stored **as-is** (no codec, no chunking, no TTL, no tags)
* In environments without IndexedDB, it returns a **Map-backed stub** and logs **once**

✅ Confirmed: in non-IDB environments, `createIDBDriver()` returns `{ save, load }` backed by an in-memory `Map`. 

### Typical usage

```js
import createIDBDriver from "./storage.js";

const legacy = createIDBDriver({ dbName: "rnr-cache", storeName: "reactiveMap" });

await legacy.save("snapshot:v1", { user: { id: 1 }, items: [1, 2, 3] });

const snap = await legacy.load("snapshot:v1");
console.log(snap);
```

> Note
> `createIDBDriver()` is intentionally “boring”. If you need TTL, chunking, scan, tags, or bulk ops, jump directly to `idbPersistence()`.

---

## **2.2.3 When `idbPersistence()` is the right choice**

Use **`idbPersistence()`** for everything “modern”:

* `get/set/has/del/clear`
* `mget/mset` bulk operations
* `scan()` for streaming reads (prefix scans, TTL index scan, tag scan)
* `sweep()` for expired-record cleanup
* Optional chunking, compression, encryption
* Optional BroadcastChannel emissions for cross-tab coordination

✅ Confirmed: the driver creates/uses auxiliary stores (`meta`, `chunks`, `tags`) and optional indexes (`by_expiresAt`, `by_tag`) when upgrading the DB schema. 

---

# **2.3 Best-Fit Use Cases**

Below are the “sweet spot” patterns this module was clearly built to support.

---

## **2.3.1 Cache-with-TTL for API/resources**

This is the core pattern:

* Write with `ttl` (milliseconds)
* Reads automatically **soft-evict** expired values

✅ Confirmed: `get()` returns `null` for expired records and schedules a background delete. 

```js
import { idbPersistence } from "./storage.js";

const cache = idbPersistence({ dbName: "app-cache" });

await cache.set("user:1", { id: 1, name: "Ava" }, { ttl: 60_000 }); // 1 minute

const user = await cache.get("user:1"); // object or null if expired
```

> Tip
> TTL here is **soft**: items are removed on `get()`, on `scan()` reads, or by calling `sweep()`/`sweepExpired()`—not automatically at the exact millisecond they expire.

---

## **2.3.2 Prefix-scoped namespaces (cheap isolation)**

Keys are plain strings. Prefixing is the intended way to create namespaces:

```js
await cache.set("feed:home:v1", { items: [/*...*/] });
await cache.set("feed:profile:42:v1", { items: [/*...*/] });

// Later:
await cache.clear("feed:home:"); // deletes only those keys (see caveats below)
```

✅ Confirmed: `clear(prefix)` uses an `IDBKeyRange.bound(prefix, prefix+"\uffff")` cursor delete for prefix-only removal. 

---

## **2.3.3 Bulk set/get under UI-friendly scheduling**

If you’re storing many entries, this driver tries to avoid blocking the main thread by slicing work.

✅ Confirmed: `mget()` and `mset()` are implemented with a cooperative “slice loop” and yield strategy (`microtask`/`raf`/`idle`). 

```js
import { idbPersistence, configureIDBScheduler } from "./storage.js";

configureIDBScheduler({ mode: "idle", sliceMs: 10 });

const cache = idbPersistence({
  dbName: "bulk-cache",
  scheduler: { mode: "raf", sliceMs: 12 }, // per-driver policy
});

await cache.mset([
  ["k1", { v: 1 }, { ttl: 5_000 }],
  ["k2", { v: 2 }, { ttl: 5_000 }],
  ["k3", { v: 3 }, { ttl: 5_000 }],
]);

const vals = await cache.mget(["k1", "k2", "k3"]);
```

> Note
> There are **two levels** of scheduler configuration:
>
> * `configureIDBScheduler()` sets **module defaults**
> * `idbPersistence({ scheduler })` sets **driver-local policy**

---

## **2.3.4 Tagging for grouped invalidation**

Tags let you attach categories to a key at write-time.

✅ Confirmed: `set(key, value, { tags })` writes tag rows into the `"tags"` store with `tk = tag + "::" + key`. 

Example:

```js
await cache.set("post:10", { id: 10 }, { tags: ["posts", "author:3"] });
await cache.set("post:11", { id: 11 }, { tags: ["posts", "author:3"] });
await cache.set("post:12", { id: 12 }, { tags: ["posts", "author:9"] });
```

This becomes powerful with `scan({ index: "tag", range: "author:3" })` (fully documented later in the API chapter).

---

## **2.3.5 Large payload storage (chunking)**

If you store payloads larger than `payload.maxChunkBytes`, the driver can chunk them into the `"chunks"` store.

✅ Confirmed: chunk keys are generated like `ck:${key}:${i}:${randId()}` and stored in `"chunks"`. 

This is ideal for:

* Persisting “application snapshot” state
* Caching large hydrated payloads
* Storing computed indexes (as a cache)

---

# **2.4 When NOT to Use This Module**

This module is extremely practical, but it is also intentionally **best-effort** and **cache-oriented**.

Below are the most important “don’t do this” guidelines.

---

## **2.4.1 Don’t use it as a source of truth database**

Reasons (all code-backed):

* `set()` **does not throw** in many failure paths; errors are generally routed to `onError()` and swallowed after best-effort handling.
* Quota conditions attempt a compaction + retry once, but may still fail silently.

✅ Confirmed: `set()` catches errors, attempts `_progressiveCompaction()` + a single retry on quota-like errors, then falls back to `cfg.onError(e)` without guaranteeing persistence. 

If you need transactional guarantees and strict error semantics, use a real DB layer (server-side) and treat this as a cache.

---

## **2.4.2 Don’t assume encryption makes it “secure storage”**

This module includes **optional AES-GCM encryption**, but:

* It is **best-effort**
* Failures are swallowed
* You can accidentally store plaintext if encryption can’t be applied

✅ Confirmed: encryption is wrapped in `try { ... } catch {}` during encode, so failure is silent. 

> Warning
> Treat encryption here as a **defense-in-depth convenience**, not as a compliance/security boundary.

### A critical implementation detail

✅ Confirmed: if you provide `crypto.deriveKey(passphrase)`, the driver currently calls it with an **empty string** (`deriveKey("")`) in both encode and decode paths. 

That means:

* Your `deriveKey` implementation must not rely on the passphrase being passed at runtime (unless you capture it elsewhere).
* If you expected the driver to prompt/accept a passphrase dynamically, it **does not**.

---

## **2.4.3 Don’t rely on maintenance helpers if you changed the store name**

The `idbPersistence()` driver allows `opts.store`, but **several free maintenance helpers assume the default schema names**:

* `compactIDB()` scans `"kv"` and mutates `"chunks"` and `"tags"` assuming default layout
* `sweepExpired()` operates on `"kv"`
* `exportIDBSnapshot()` reads `"kv"` + `"chunks"`

✅ Confirmed: `compactIDB()` calls `_scanStore(db, "kv", ...)` and then mutates `"chunks"` and `"tags"`. 

> Warning
> If you use `idbPersistence({ store: "myStore" })`, do **not** run `compactIDB()` as-is unless you are sure your DB also uses `"kv"` for the main records.
>
> In the worst case, a helper that doesn’t see your “in-use chunk references” may treat chunks as orphans and delete them.

---

## **2.4.4 Don’t assume deletes/overwrites automatically reclaim chunk storage**

The driver can create chunk records for large values, but:

* `del(key)` removes the record in the main store and related meta/tag rows
* It does **not** delete chunk rows for that key
* Overwriting a chunked value also does **not** delete old chunks

✅ Confirmed: `del()` deletes from `cfg.store` and attempts tag/meta cleanup, but does not delete from `"chunks"`. 

This is fine for cache usage (where compaction is occasional), but it is a bad fit for workloads like:

* Frequently updating large blobs under the same keys
* Using IndexedDB as an append/replace log without periodic cleanup

If you do this anyway, you must schedule compaction (`compactIDB()` or driver-side quota compaction behavior) as part of your maintenance strategy.

---

## **2.4.5 Don’t depend on BroadcastChannel for correctness**

Broadcasting is “nice to have” for cross-tab coordination, but:

* It’s guarded by feature detection
* All posting is wrapped in `try/catch`
* It’s never required for driver correctness

✅ Confirmed: broadcast posting is best-effort and will fail silently if unavailable. 

Use it for:

* “invalidate / refresh” hints across tabs

Not for:

* enforcing correctness or strict locking

---

# **2.5 Common Anti-Patterns (and Better Alternatives)**

## **Anti-pattern: Storing forever with no TTL**

If you never set TTL, the DB can grow without bound.

**Better:**

* Use TTL for cache entries
* Run `sweep()`/`sweepExpired()` periodically for cooperative cleanup

✅ Confirmed: `sweep()` deletes items with `expiresAt <= now`, using the TTL index when present. 

---

## **Anti-pattern: Expecting `clear(prefix)` to fully “clean everything”**

Prefix clear removes records and some metadata, but does not guarantee tag/chunk cleanup for those keys.

**Better:**

* Use `clear(prefix)` for fast main-store invalidation
* Then periodically run compaction to reclaim space

✅ Confirmed: prefix clear deletes keys and tries to delete meta keys; tag cleanup is explicitly “best-effort / may be skipped”. 

---

## **Anti-pattern: Using export/import as a reliable backup for encrypted/compressed payloads**

The snapshot tools are meant for best-effort export/import.

✅ Confirmed (important): `exportIDBSnapshot()` attempts a fallback call to `decodeValue(...)`, but `decodeValue` is scoped inside `idbPersistence()` and is not available to the snapshot helper as written—meaning this fallback can throw if executed. 

**Practical implication:**

* Snapshot export is safest when your payloads are plain JSON (so `DEFAULT_CODEC.deserialize(...)` succeeds).
* If you rely on compression/encryption/custom codecs, treat snapshots as **experimental** unless the implementation is updated.

---

# **2.6 Summary (Use / Don’t Use)**

Use RawNode Reactive Storage when you want:

* ✅ A **fast client cache** with TTL
* ✅ Best-effort persistence with **non-blocking sliced work**
* ✅ Optional chunking and basic cross-tab invalidation hints

Avoid it when you need:

* ❌ Strict “must persist” guarantees
* ❌ Security-grade encrypted storage guarantees
* ❌ Fully automated garbage collection for chunk data without scheduled compaction
* ❌ Schema-agnostic maintenance helpers (unless you keep defaults)

---

# 🎉 **CHAPTER 2 COMPLETE**

## **Reply: “Begin Chapter 3” to continue.**

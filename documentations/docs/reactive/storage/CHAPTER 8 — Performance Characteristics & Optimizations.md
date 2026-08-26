# **RawNode Reactive Storage — `resources/assets/js/reactive/libs/storage.js` Documentation**

## **CHAPTER 8 — Performance Characteristics & Optimizations**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Performance Design Goals**

`storage.js` is built around one core idea:

> **Your persistence layer should never be the reason the UI janks.**

This module achieves that by combining:

* **Cooperative scheduling** (time-sliced loops that yield between chunks of work)
* **Chunked payload storage** for large values (avoids huge single puts/gets)
* **Optional indexes** for TTL sweeps and tag scans
* **Best-effort cleanup/compaction** when quota is hit

✅ **Confirmed:** The global scheduling defaults are `{ mode: "microtask", sliceMs: 7 }` and are used as defaults for new `idbPersistence()` drivers unless overridden per-driver.

---

# **2. Cooperative Scheduling: Your Main Performance Lever**

## **2.1 The scheduler in one sentence**

The scheduler exists to **slice long loops into time-budgeted chunks**, yielding between chunks using one of:

* `"microtask"` → yields via `Promise.resolve()`
* `"raf"` → yields via `requestAnimationFrame()` when available
* `"idle"` → yields via `requestIdleCallback()` when available, with a timeout clamped to **4–50ms** based on `sliceMs`

✅ **Confirmed:** `_sliceLoop()` runs `fn(i)` repeatedly until the `sliceMs` budget is consumed, then yields once, then continues.

## **2.2 Mode tradeoffs**

| Mode        | Yield mechanism           | Best for                                                  | Risk                                                       |
| ----------- | ------------------------- | --------------------------------------------------------- | ---------------------------------------------------------- |
| `microtask` | `Promise.resolve()`       | Max throughput, background batch work                     | Can starve rendering if you run large batches continuously |
| `raf`       | `requestAnimationFrame()` | UI-first apps (animations, scroll-heavy views)            | Slightly lower throughput                                  |
| `idle`      | `requestIdleCallback()`   | Background cleanup (`sweep`, compaction), prefetch caches | Not available everywhere; falls back to microtask          |

> Tip
> For **UI responsiveness**, prefer `raf` or `idle`. For **bulk import / batch warm-up**, prefer `microtask`.

## **2.3 `sliceMs` tradeoffs**

`sliceMs` is the time budget per slice. Default is **7ms**.

* **Lower `sliceMs`** → more yields, smoother UI, lower throughput
* **Higher `sliceMs`** → fewer yields, higher throughput, more chance of noticeable jank

✅ **Confirmed:** `sliceMs` is coerced to an integer and must be `> 0` when configured globally.

### Example: global UI-friendly policy

```js
import { configureIDBScheduler } from "./storage.js";

configureIDBScheduler({ mode: "raf", sliceMs: 6 });
```

✅ This changes module-wide defaults for loops that use `__SCHED` (including driver defaults).

### Example: per-driver policy (recommended)

```js
import { idbPersistence } from "./storage.js";

const store = idbPersistence({
  dbName: "app-cache",
  scheduler: { mode: "idle", sliceMs: 5 },
});
```

✅ **Confirmed:** each driver derives a `POLICY` from `cfg.scheduler` or falls back to module defaults.

---

# **3. Complexity & Cost Drivers**

IndexedDB itself is implemented per-browser, so “Big-O” is best understood as:

* **work you do in JS** (serialization, chunk join/split, loops)
* **number of IDB requests** (cursor iterations, `get`, `put`, `delete` calls)

## **3.1 Operations at a glance**

| Operation         | Typical cost                                  | Worst-case cost                   | Key cost drivers                                                    |
| ----------------- | --------------------------------------------- | --------------------------------- | ------------------------------------------------------------------- |
| `has(key)`        | ~1 IDB request                                | ~1 IDB request                    | Does **not** check TTL; it only checks key existence                |
| `get(key)`        | 1 record fetch + decode                       | + N chunk fetches + join + decode | Chunk count, payload size, compression/encryption decode            |
| `set(key, value)` | encode + 1 `put` (+ meta/tag puts)            | + N chunk puts + tag writes       | Serialization, checksum, chunk count, tag count                     |
| `del(key)`        | deletes kv + meta + tag rows                  | depends on tag count              | Tag cleanup requires reading meta tags first                        |
| `clear()`         | clears stores                                 | —                                 | Clearing `kv/meta/tags/chunks` is a full wipe                       |
| `clear(prefix)`   | cursor delete range                           | O(records in prefix)              | Deletes `kv` + `meta`, but **does not clear `chunks`** in this path |
| `mget(keys[])`    | sliced `get` loop                             | depends on key count              | Uses `_sliceLoop` with POLICY                                       |
| `mset(entries[])` | sliced `set` loop                             | depends on entry count            | Each `set` is awaited sequentially                                  |
| `scan(...)`       | cursor iteration + decode                     | + chunk reassembly per row        | `onChunk` flush uses time budget; heavy callback can still block    |
| `sweep(now)`      | TTL-index cursor deletes                      | may do little without TTL index   | Relies on `by_expiresAt` index when present                         |
| quota retry       | sweep + prune tags + prune chunks + retry set | can be expensive                  | Automatic “progressive compaction” on quota errors                  |

---

# **4. The Real Hot Paths**

## **4.1 Encoding/decoding dominates CPU time**

Every stored value goes through:

1. `serialize(value)` (default JSON)
2. `TextEncoder` → bytes (or fallback)
3. optional **gzip compression** (`CompressionStream("gzip")`)
4. optional **AES-GCM encryption** (`crypto.subtle.encrypt`)
5. always computes **adler32 checksum** (byte scan)

✅ **Confirmed:** checksum validation is enforced on decode when `meta.checksum != null`, throwing `"checksum_mismatch"` on mismatch.

### Performance implication

* Even with no compression/encryption, **serialization + checksum** is still a full pass over the payload bytes.
* For large objects, CPU time will be dominated by:

  * JSON stringify/parse (or your custom codec)
  * checksum scan
  * encryption/compression transforms (if enabled)

---

## **4.2 Chunking dominates I/O time for large values**

Default chunk threshold: **512 × 1024 bytes (512KiB)**.

When chunking triggers, `set()`:

* splits the encoded bytes into `n = ceil(len / maxChunkBytes)` chunks
* stores each chunk under `"chunks"` store
* stores the `kv` record with `rec.chunks = [ck1, ck2, ...]`

✅ **Confirmed:** chunk writes are scheduled via `_sliceLoop(n, ...)` using the driver’s POLICY.

### Performance implication

* Smaller `maxChunkBytes` → more chunk records → slower `set/get`, more overhead.
* Larger `maxChunkBytes` → fewer chunks, but individual records become bigger.

> Tip
> If you regularly store multi-megabyte payloads, **increase `maxChunkBytes`** to reduce chunk count.

---

## **4.3 Reads of expired values are “soft-evicted”**

When `get()` hits an expired record:

* it returns `null`
* it schedules a background delete via `withTxn(..., "readwrite")`

✅ **Confirmed:** this keeps reads fast and avoids blocking the caller with deletion work.

### Performance implication

* Expired rows can remain on disk until:

  * they are read (`get` / `scan` doGet), or
  * you run `sweep()` / `sweepExpired()`

---

## **4.4 `scan()`’s callback is the hidden cost**

`scan()` batches decoded `{key, value}` rows into `items[]` and flushes them to `onChunk(rows)` periodically, then yields once.

✅ **Confirmed:** `onChunk` is called synchronously and can block if you do heavy work inside it.

> Warning
> `scan()` yields **after** calling `onChunk`. If your `onChunk` does expensive synchronous work, you can still freeze the UI.

---

# **5. Optimization Playbook**

## **5.1 Pick the right scheduling policy**

### UI-first app preset

```js
import { idbPersistence } from "./storage.js";

export const store = idbPersistence({
  dbName: "app-cache",
  scheduler: { mode: "raf", sliceMs: 5 },
});
```

### Throughput-first preset (bulk import, warm cache)

```js
import { idbPersistence } from "./storage.js";

export const store = idbPersistence({
  dbName: "app-cache",
  scheduler: { mode: "microtask", sliceMs: 12 },
});
```

✅ `_sliceLoop` respects the POLICY budget and yields using your chosen mode.

---

## **5.2 Tune chunk size intentionally**

If you store mostly “small JSON” (< 100KB), chunking is rarely needed.

If you store big blobs (hundreds of KB to MB), chunk count matters.

```js
import { idbPersistence } from "./storage.js";

const store = idbPersistence({
  dbName: "media-cache",
  payload: {
    maxChunkBytes: 1024 * 1024, // 1MiB chunks
    useCompression: false,
    useEncryption: false,
  },
});
```

✅ **Confirmed:** chunking triggers when `enc.u8.length > maxChunkBytes` and `maxChunkBytes > 0`.

---

## **5.3 Compression: use it only when payloads are “worth it”**

Compression only runs when:

* `meta.compress === true`
* `cfg.payload.useCompression === true`
* `CompressionStream` APIs exist
* payload > 64 bytes

```js
await store.set("user:42", user, { compress: true });
```

> Tip
> Compression is typically a **space** optimization first, **performance** optimization second.
> It can reduce quota pressure, but it adds CPU cost (gzip encode/decode).

---

## **5.4 Encryption: avoid per-call key derivation overhead**

Encryption runs when:

* driver has `payload.useEncryption === true`
* crypto is available
* `cfg.crypto.key` **or** `cfg.crypto.deriveKey` exists

✅ **Confirmed:** the module prefers `cfg.crypto.key`; otherwise it calls `cfg.crypto.deriveKey("")` (empty string).

> Warning
> If you supply `deriveKey`, it may be invoked frequently. For performance, prefer passing a precomputed `CryptoKey` via `crypto.key`.

### Example: provide a stable key (best for performance)

```js
import { idbPersistence } from "./storage.js";

// Example only: you must implement your own secure key loading strategy.
const keyMaterial = await crypto.subtle.importKey(
  "raw",
  new TextEncoder().encode("replace-with-real-secret"),
  { name: "PBKDF2" },
  false,
  ["deriveKey"]
);

const key = await crypto.subtle.deriveKey(
  { name: "PBKDF2", salt: new Uint8Array([1,2,3,4]), iterations: 100000, hash: "SHA-256" },
  keyMaterial,
  { name: "AES-GCM", length: 256 },
  false,
  ["encrypt", "decrypt"]
);

const store = idbPersistence({
  dbName: "secure-cache",
  payload: { useEncryption: true },
  crypto: { key, ivBytes: 12 },
});
```

✅ Encryption uses AES-GCM with IV bytes clamped to 12–16.

---

## **5.5 Tags: powerful, but not free**

When you pass `meta.tags`, `set()`:

* stores tags in `"meta"` as an array
* inserts tag rows into `"tags"` store as `{ tk: tag + "::" + key, key, tag }`

This means **extra writes per tag**.

> Tip
> Use tags for higher-level invalidation/search patterns.
> Don’t attach huge tag arrays to every record unless you truly need it.

---

## **5.6 Keep storage from bloating: sweep + compact**

### Sweep expired items (in-driver)

```js
const removed = await store.sweep();
console.log("Removed expired:", removed);
```

✅ `sweep()` deletes expired records via the TTL index when present and emits a broadcast when it removes items.

### Sweep expired items (free function)

```js
import { sweepExpired } from "./storage.js";

const { removed } = await sweepExpired("app-cache");
console.log("Removed expired:", removed);
```

✅ `sweepExpired()` performs the same general approach on the `"kv"` store.

### Compact orphan chunks + stale tag rows

```js
import { compactIDB } from "./storage.js";

const { freed } = await compactIDB("app-cache");
console.log("Bytes freed:", freed);
```

✅ **Confirmed:** `compactIDB()` builds an “in-use chunk set” from `"kv"`, deletes orphaned `"chunks"`, and prunes `"tags"` rows missing matching `"meta"`.

---

# **6. Memory & Storage Growth Characteristics**

## **6.1 On-disk stores and what they cost**

A single `set(key, value, meta)` can touch up to **4 stores**:

* `kv` → main record (plus `rec.chunks[]` if chunked)
* `chunks` → chunk payloads (only if chunked)
* `meta` → savedAt/size/tags
* `tags` → one row per tag

✅ Confirmed by `set()` transaction store list: `[cfg.store, "meta", "tags", "chunks"]`.

### Practical implications

* Many tags = many rows in `tags`
* Chunking = many rows in `chunks`
* TTL does not automatically delete until you sweep (or read the key)

---

## **6.2 Prefix clear can leave garbage behind**

`clear(prefix)` deletes:

* `kv` rows in the key range
* `meta` for those keys

…but it does **not** clear `chunks` in that prefix path.

> Warning
> If you rely heavily on prefix clears for chunked payloads, you should schedule periodic `compactIDB()` to reclaim orphan chunks.

---

## **6.3 SSR / no-IDB environments: different performance profile**

If IndexedDB is not available, `idbPersistence()` returns an in-memory driver:

* `Map` for values
* `Map(tag → Set(keys))`
* `Map(key → expiresAt)`

✅ **Confirmed:** this path is synchronous-memory fast, but it is **non-persistent** and `available()` returns `false`.

---

# **7. Avoid This List**

* **Avoid storing multi-megabyte values with a tiny `maxChunkBytes`.**
  It multiplies IDB requests (`chunks`) and slows both `set()` and `get()`.

* **Avoid heavy synchronous work inside `scan({ onChunk })`.**
  `onChunk` is called synchronously; yielding happens *after* it returns.

* **Avoid disabling `ttlIndex` if you depend on `sweep()`/`sweepExpired()`.**
  The sweep logic prefers the TTL index `"by_expiresAt"`; without it, expiry cleanup may not behave as you expect.

* **Avoid assuming `has(key)` respects TTL.**
  `has()` checks for key existence only; expired-but-not-yet-swept keys can still return `true`.

* **Avoid frequent `clear(prefix)` in chunk-heavy workloads without compaction.**
  Prefix clear does not clear `chunks` in the prefix path.

* **Avoid enabling compression globally and marking everything `compress: true` for tiny payloads.**
  Compression only triggers above 64 bytes, but still adds overhead checks and may not help much.

---

# **8. Summary**

In practice, the biggest performance wins come from:

1. **Choosing the right scheduler mode** (`raf`/`idle` for UI, `microtask` for throughput)
2. **Tuning `maxChunkBytes`** to reduce chunk count for large values
3. **Using tags intentionally** (they are extra writes)
4. **Running maintenance** (`sweep`, `compactIDB`) to prevent quota pressure
5. **Precomputing encryption keys** (prefer `crypto.key` over derive-per-call)

---

# 🎉 **CHAPTER 8 COMPLETE**

Reply: “Begin Chapter 9” to continue.

<!-- :contentReference[oaicite:66]{index=66} -->

# **RawNode Reactive — storage.js Documentation**

## **CHAPTER 3 — Mental Model and Internal Architecture**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Mental Model Overview**

`storage.js` contains **two IndexedDB drivers** plus a set of **maintenance / introspection helpers**:

* **Legacy driver**: `createIDBDriver()` (also the **default export**) — minimal `save()` / `load()` snapshot storage for older codepaths. ✅ Confirmed
* **Modern driver**: `idbPersistence()` — feature-complete KV persistence with TTL, tags, chunking, optional compression/encryption, cooperative scheduling, and cross-tab broadcast. ✅ Confirmed
* **Maintenance helpers**: estimate usage, compact, sweep expired, list keys, export/import snapshots, broadcast subscription. ✅ Confirmed

At runtime, `idbPersistence()` chooses **IndexedDB** when available — otherwise it activates a **memory fallback** driver intended for SSR and non-IDB environments. ✅ Confirmed

---

## **1.1 The Two Pipelines That Matter**

The entire module becomes easy to reason about if you internalize two flows:

### **Write flow (`set`)**

1. **Serialize** (codec) → string
2. **Encode** (UTF-8-ish) → `Uint8Array`
3. Optional: **compress** (`gzip`)
4. Optional: **encrypt** (`AES-GCM`)
5. **Checksum** (Adler-32)
6. Optional: **chunk** payload into `"chunks"` store
7. Write record to `"kv"` + `"meta"` + `"tags"`
8. Emit best-effort **BroadcastChannel** message

✅ Confirmed (steps 1–8 exist in code)

### **Read flow (`get`)**

1. Read record from `"kv"`
2. If expired → **return `null`** and schedule delete (soft eviction)
3. If chunked → fetch chunks from `"chunks"` and reassemble
4. **Decrypt → Decompress → Verify checksum**
5. **Deserialize** (codec) → value
6. On decode error → report to `onError` and return `null`

✅ Confirmed (soft TTL + decode)

---

## **1.2 Architecture Diagram**

```txt
          ┌────────────────────────────────────────────────────────┐
          │                    idbPersistence()                    │
          │  (driver instance: cfg + POLICY + cached connection)    │
          └────────────────────────────────────────────────────────┘
                    │
                    │ open / upgrade
                    ▼
     ┌──────────────┬──────────────┬───────────────┬───────────────┐
     │   "kv" store  │  "meta"      │   "tags"      │   "chunks"     │
     │ keyPath: key  │ keyPath: key │ keyPath: tk   │ keyPath: ck    │
     │ expiresAt idx │ tags[] idx   │ by_tag idx    │ chunk blobs     │
     └──────────────┴──────────────┴───────────────┴───────────────┘
          │                 │               │                 │
          │ set/get          │ set/del       │ scan(tag)       │ get(chunked)
          ▼                 ▼               ▼                 ▼

  codec.serialize → (gzip?) → (AES-GCM?) → checksum → (chunk?) → kv/meta/tags → broadcast
  kv read → (soft TTL) → (reassemble?) → decrypt → decompress → checksum → codec.deserialize
```

Stores + indexes are created during `onupgradeneeded`. ✅ Confirmed

---

# **2. Feature Gates and Runtime Modes**

`storage.js` is intentionally “build-free” and uses **feature gates** so it can run in:

* Browsers (full feature set)
* Worker-like contexts (`self`)
* SSR / test environments (memory fallback; limited capabilities)

It computes a local global reference `G` without leaking globals, and feature-detects:

* IndexedDB (`HAS_IDB`)
* BroadcastChannel (`HAS_BC`)
* `requestAnimationFrame` / `requestIdleCallback`
* WebCrypto SubtleCrypto (`HAS_CRYPTO`)
* Compression Streams (`HAS_COMPRESSION`)
* A monotonic clock (`performance.now` fallback)

✅ Confirmed

> Note
> `idbPersistence()` will **not throw** just because IndexedDB is missing — it returns a memory driver instead. ✅ Confirmed

---

# **3. Cooperative Scheduler and Time Slicing**

Large persistence tasks (multi-set, chunk writes, scans) can freeze the UI if done synchronously. This module avoids that by implementing a **cooperative scheduler** with a **time budget** (“slice”) and yielding between slices.

## **3.1 Module-Level Scheduler Defaults**

There is a module-local scheduler state:

* `__SCHED.mode` defaults to `"microtask"`
* `__SCHED.sliceMs` defaults to `7`

✅ Confirmed

You can change it with `configureIDBScheduler()` which updates module defaults. ✅ Confirmed

## **3.2 Slice Loop Core Algorithm**

The time-sliced loop is `_sliceLoop(count, fn, policy)`:

* It runs `fn(i)` repeatedly until the current slice budget is exceeded
* Then yields once using:

  * RAF when `mode === "raf"`
  * Idle callback when `mode === "idle"`
  * Otherwise `Promise.resolve()` (microtask-ish)
    ✅ Confirmed

> Tip
> If your UI is sensitive (e.g., rendering lists while caching), set `mode: "idle"` or `"raf"` with a small `sliceMs` to reduce jank. The driver uses a per-instance `POLICY`, but the module defaults are still important because `idbPersistence()` seeds its scheduler from `__SCHED`. ✅ Confirmed

## **3.3 Driver-Level Scheduling Policy**

Each `idbPersistence()` instance copies the scheduler config into an internal `POLICY`:

* `POLICY.mode` comes from `opts.scheduler.mode` or module default
* `POLICY.sliceMs` comes from `opts.scheduler.sliceMs` or module default

✅ Confirmed

This `POLICY` is used in:

* Chunk writes (`set`)
* Tag writes (`set`)
* `mget`, `mset`
* Parts of `scan`

✅ Confirmed

---

# **4. Storage Schema and Record Shapes**

When the DB is opened (or upgraded), the driver ensures:

* Main KV store: `cfg.store` (default `"kv"`) with `keyPath: "key"`
* Auxiliary stores (always created):

  * `"meta"` with `keyPath: "key"`
  * `"chunks"` with `keyPath: "ck"`
  * `"tags"` with `keyPath: "tk"`

✅ Confirmed

It also creates indexes (if enabled):

* `"kv"`: index `"by_expiresAt"` on `"expiresAt"`
* `"meta"`: index `"by_tag"` on `"tags"` (multiEntry)
* `"tags"`: index `"by_tag"` on `"tag"`

✅ Confirmed

## **4.1 Object Store Overview**

|                        Store | Key Path | What it contains                      | Why it exists                 |
| ---------------------------: | :------- | :------------------------------------ | :---------------------------- |
| `cfg.store` (default `"kv"`) | `key`    | Primary record: TTL + payload pointer | Fast `get/set/del/scan/sweep` |
|                     `"meta"` | `key`    | Metadata: tags, savedAt, size         | Secondary queries, cleanup    |
|                     `"tags"` | `tk`     | One row per (tag, key) pair           | Efficient tag scanning        |
|                   `"chunks"` | `ck`     | Payload chunks as ArrayBuffers        | Large payload persistence     |

✅ Confirmed

## **4.2 KV Record Shape (Conceptual)**

A `"kv"` record is built in `set()` as:

* `key: string`
* `expiresAt: number` (0 if no TTL)
* `size: number` (byte length of encoded payload)
* Either:

  * `value: ArrayBuffer` (inline payload), or
  * `chunks: string[]` (chunk keys)

Optional fields may exist if used:

* `cmp: "gzip"` when compression was applied
* `enc: { alg: "AES-GCM", iv: string }` when encryption was applied
* `checksum: number` (Adler-32)

✅ Confirmed

> Note
> The read code defensively handles `rec.value` being a string, which implies **backward/legacy data tolerance** in the DB. The current write path stores ArrayBuffers. ✅ Confirmed

## **4.3 Meta Record Shape**

`"meta"` gets a lightweight row:

* `key`
* `savedAt: Date.now()`
* `size` (encoded size)
* `tags: string[]`

✅ Confirmed

## **4.4 Tags Record Shape**

For each tag, `"tags"` gets:

* `tk: tag + "::" + key`
* `key`
* `tag`

✅ Confirmed

---

# **5. Write Path Details: Serialization, Compression, Encryption, Chunking**

This is the most important internal “stack” to understand, because it explains storage size, performance, and compatibility.

## **5.1 Codec: Value → String**

By default, the driver uses JSON:

* `serialize(v) = JSON.stringify(v)`
* `deserialize(s) = JSON.parse(String(s))`

✅ Confirmed

You can override this via `opts.codec`. ✅ Confirmed

## **5.2 Encode: String → Uint8Array**

The module uses `TextEncoder/TextDecoder` when available, otherwise a manual char-code mapping. ✅ Confirmed

## **5.3 Compression: Opt-in per write**

Compression only happens when **all** are true:

* Per-write `meta.compress === true`
* Global `cfg.payload.useCompression === true`
* The browser has `CompressionStream` / `DecompressionStream`
* Payload length is > 64 bytes

If it succeeds, `rec.cmp = "gzip"`. ✅ Confirmed

> Tip
> This design lets you enable compression globally (capability) but selectively compress only the payloads that benefit (large repetitive JSON), instead of paying CPU cost on every write. ✅ Confirmed

## **5.4 Encryption: Global opt-in**

Encryption is controlled by global payload config:

* `encrypt = cfg.payload.useEncryption === true`

There is **no per-write `meta.encrypt` flag** in this driver’s `set()` signature; encryption is all-or-nothing per driver instance. ✅ Confirmed

When enabled, encryption attempts AES-GCM with a random IV:

* IV size comes from `cfg.crypto.ivBytes` (default 12), clamped to `[12..16]`
* Stores `rec.enc = { alg: "AES-GCM", iv: base64(iv) }`

✅ Confirmed

### **Important nuance: deriveKey is called with an empty string**

If you provide `crypto.deriveKey(passphrase)`, the driver calls it as `deriveKey("")`. ✅ Confirmed

✅ Confirmed behavior:

* Your `deriveKey()` must either:

  * ignore the argument, or
  * treat `""` as a valid input and still produce the intended key.

## **5.5 Checksum: Integrity on decode**

After compression/encryption, the driver computes an Adler-32 checksum and stores it in `rec.checksum`. On decode, if checksum exists and doesn’t match, it throws `"checksum_mismatch"` (internally caught by callers). ✅ Confirmed

## **5.6 Chunking: Large payload support**

Chunking is enabled when:

* `cfg.payload.maxChunkBytes > 0` (default 512KB)
* Encoded payload byte length exceeds `maxChunkBytes`

Then:

* The payload is split into `n = ceil(len / maxChunkBytes)` chunks
* Each chunk is stored in `"chunks"` with a generated key:

  * `ck:${key}:${i}:${randId()}`
* The `"kv"` record stores `rec.chunks = [ck0, ck1, ...]`

✅ Confirmed

> Warning
> Chunk keys include a random suffix, which means rewriting the same key will generate **new chunk keys**. If a write fails mid-way or a delete path misses cleanup, orphan chunks can accumulate. This is why compaction utilities exist (see §7). ✅ Confirmed (random chunk key + compaction exists)

---

# **6. Read Path Details: TTL, Reassembly, Decode**

## **6.1 TTL Is Soft-Eviction**

A TTL is stored as `expiresAt = Date.now() + ttl` (or 0 when no TTL). ✅ Confirmed

During reads (and during scans), expiration is enforced as **soft eviction**:

* If a record is expired, it returns `null`
* It attempts to delete the stale record in the background (best-effort)

✅ Confirmed (scan soft-evict)

## **6.2 Chunk Reassembly**

If `rec.chunks` exists and has entries, the driver:

* Fetches each chunk key from `"chunks"`
* Concatenates them into one `Uint8Array`
* Decodes the final payload

✅ Confirmed

> Note
> Chunk reads are performed in a separate transaction helper (`withTxn`), which avoids relying on a single long-lived cursor transaction for chunk IO. ✅ Confirmed

## **6.3 Decode Order: Decrypt → Decompress → Verify → Deserialize**

Decode applies operations in this order:

1. If `meta.enc.alg === "AES-GCM"` and crypto is available → decrypt
2. If `meta.cmp === "gzip"` and compression streams exist → decompress
3. If `meta.checksum` exists → verify checksum
4. `cfg.codec.deserialize(...)`

✅ Confirmed (encode order + decode checks)

---

# **7. Iteration, Cleanup, and Compaction Model**

## **7.1 `scan()` is a Pull-and-Flush Iterator**

`scan()` gathers decoded rows into an internal buffer and flushes them via `onChunk(rows)`:

* It pushes `{ key, value }` into `items[]`
* When a time budget is exceeded, it calls `onChunk` with the current batch
* It yields according to `POLICY.mode` to keep UI responsive

✅ Confirmed

It supports different sources:

* Prefix scan (default)
* TTL scan (`index: "ttl"`) using `"by_expiresAt"` when present
* Tag scan (`index: "tag"`, `range: "<tag>"`) using `"tags".index("by_tag")`

✅ Confirmed

> Warning
> The code path for `index: "ttl"` selects the expiresAt index, but the provided API signature also includes a `range` parameter that is **not** applied to the TTL cursor in the shown implementation. Treat TTL scans as “scan in expiresAt order + optional limit/reverse” rather than a precise ranged query. ✅ Confirmed (ttl index selection + lack of range usage shown)

## **7.2 `sweep()` is the canonical expiration purge**

`sweep(now)` deletes records with `expiresAt <= now` and returns the number removed, preferring the `"by_expiresAt"` index when present. ✅ Confirmed

If it removed anything, it broadcasts `{ type: "sweep", removed }`. ✅ Confirmed

## **7.3 Quota Handling Uses Progressive Compaction**

On quota errors during `set()` (QuotaExceededError or message includes `"Quota"`), the driver will:

1. Run `_progressiveCompaction()`
2. Retry the `set()` once

✅ Confirmed

Progressive compaction does:

1. Sweep expired
2. Delete tag rows that point to missing meta rows
3. Delete chunk rows not referenced by any KV record

✅ Confirmed

---

# **8. SSR and Memory Fallback Driver**

When IndexedDB is not available, `idbPersistence()` returns a memory driver backed by:

* `Map` for values
* `Map<tag, Set<key>>` for tags
* `Map<key, expiresAt>` for TTL

✅ Confirmed

The fallback supports:

* `get/set/has/del/clear`
* `mget/mset`
* `scan({ prefix, onChunk })`
* `sweep(nowTs)`
* `available()` returns `false`

✅ Confirmed

> Note
> The memory driver’s `scan()` only supports `prefix` filtering. It does **not** implement tag index scanning or TTL index scanning behavior identical to IndexedDB. ✅ Confirmed (scan signature)

---

# **9. Cross-Tab Broadcast Model**

Inside `idbPersistence()`, a `BroadcastChannel` is created if available and `cfg.channel` is truthy. Messages include:

* `db: cfg.dbName`
* `t: Date.now()`
* plus `{ type, key?, removed?, prefix? }`

✅ Confirmed

The driver emits broadcasts on:

* `set` → `{ type: "set", key }`
* `del` → `{ type: "del", key }`
* `clear` → `{ type: "clear" }` or `{ type: "clear", prefix }`
* `sweep` → `{ type: "sweep", removed }`

✅ Confirmed

### **Subscription helper: `onIDBBroadcast(dbName, handler)`**

A helper exists to listen for broadcasts. ✅ Confirmed

⚠️ Needs verification
The handler currently checks `m.db === dbName` where `m` is the `"message"` event object from `addEventListener("message", ...)`. In standard BroadcastChannel, the payload is usually in `event.data`. The code may be relying on a nonstandard event shape. ✅ Confirmed (current check in code)

---

# **10. Summary**

You can now reason about `storage.js` as:

* A **cooperatively scheduled** persistence layer with an explicit, predictable storage schema
* A clear payload pipeline:

  * serialize → encode → (compress) → (encrypt) → checksum → (chunk)
* Soft TTL eviction plus explicit sweeping/compaction
* Best-effort cross-tab invalidation signals via BroadcastChannel
* A safe SSR fallback that preserves API shape, but not every feature

In Chapter 4, we’ll move from internals to the first “developer-facing” layer: **Quick Start and minimal working usage patterns**, setting you up for the full API reference in Chapter 5.

---

Reply: **“Begin Chapter 4”** to continue.

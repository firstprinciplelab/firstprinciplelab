# **RawNode Reactive — storage.js Documentation**

## **CHAPTER 13 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **13.1 Appendix Purpose**

This appendix is a **quick-reference** for:

* Terms used throughout `storage.js` (glossary)
* The **actual on-disk IndexedDB schema** created by `idbPersistence()`
* Broadcast message contracts (`BroadcastChannel`)
* Scheduler terminology and yield behavior
* Common internal record shapes (“state snapshots”)
* Maintenance helper “cheat sheet”
* Test-only exports

Everything below is grounded in the module’s source-of-truth implementation. 

---

# **13.2 Glossary (Module-Specific Terms)**

### **IndexedDB / IDB**

A browser storage API that persists structured data in an origin-scoped database. This module uses IndexedDB when available (`HAS_IDB`).

---

### **Driver**

An object implementing a small persistence API (e.g. `get`, `set`, `del`, `scan`). In this module:

* **Legacy driver**: `createIDBDriver()` (minimal snapshot store)
* **Feature driver**: `idbPersistence()` (KV + TTL + tags + chunking + broadcast)

---

### **KV Store (“kv”)**

The default primary store used by `idbPersistence()` for key/value records (`store: "kv"` by default).

> Note
> The store name is configurable via `opts.store`, but the maintenance helpers assume `"kv"` unless told otherwise (e.g. `listIDBKeys({ store })`).

---

### **Auxiliary Stores**

`idbPersistence()` creates/ensures extra stores (in addition to `cfg.store`) during upgrades:

* `"meta"` (keyPath `"key"`)
* `"chunks"` (keyPath `"ck"`)
* `"tags"` (keyPath `"tk"`)

These are used for metadata, chunked payloads, and tag lookup.

---

### **TTL / expiresAt**

TTL is provided per write as `meta.ttl` (ms). The driver computes:

* `expiresAt = Date.now() + ttl` (or `0` if no TTL)

Expired records are **soft-evicted**: reads return `null` and deletion is best-effort (sometimes scheduled “in the background”). (See “Soft-evict” below.)

---

### **Soft-evict**

When a record is detected as expired during a read/scan, it is treated as missing (`null`) and may be deleted as a cleanup step (best-effort). This is visible in `scan()` and also in `get()` behavior (soft TTL).

---

### **Chunking**

Large payloads are split into multiple `"chunks"` store entries when:

* `cfg.payload.maxChunkBytes > 0` **and**
* encoded payload size exceeds that limit

The KV record then stores `rec.chunks = [ck1, ck2, ...]`, and the bytes are reassembled on read.

---

### **Codec**

A `{ serialize, deserialize }` pair. Default is JSON:

* `serialize(v) => JSON.stringify(v)`
* `deserialize(s) => JSON.parse(String(s))`

---

### **Compression**

Optional gzip compression using `CompressionStream("gzip")` when enabled and supported:

* Must pass `meta.compress === true` **and**
* `cfg.payload.useCompression === true` **and**
* `CompressionStream`/`DecompressionStream` exist

---

### **Encryption**

Optional AES-GCM via WebCrypto:

* Only used when `cfg.payload.useEncryption === true` and a crypto key source exists (`cfg.crypto.key` or `cfg.crypto.deriveKey`)

The encoded payload stores encryption metadata:

* `enc = { alg: "AES-GCM", iv: "<base64>" }` (written to the KV record).

---

### **Checksum**

A small integrity check computed with `adler32()` over the final encoded bytes. It’s stored as `rec.checksum` and verified during decode.

---

### **Scheduler Policy / Time Slicing**

The module uses a cooperative, non-blocking slicing approach:

* Global module scheduler: `__SCHED = { mode: "microtask", sliceMs: 7 }` by default
* Operations like chunk writes and tag writes use `_sliceLoop(...)` with yields between slices.

This is how `set()`, `mset()`, and parts of `scan()` avoid blocking the main thread.

---

### **Broadcast**

Cross-tab best-effort notification using `BroadcastChannel`, enabled when supported (`HAS_BC`) and when a channel name is configured (`cfg.channel`).

---

# **13.3 IndexedDB Schema Reference (What Actually Gets Created)**

## **13.3.1 Store Creation**

During `onupgradeneeded`, the driver ensures:

1. **Primary store**
   `cfg.store` (default `"kv"`) with keyPath `"key"`

2. **Extra stores (optional)**
   `cfg.extraStores[]` are created as plain object stores (no keyPath specified).

3. **Auxiliary stores (always ensured)**

* `"meta"` with keyPath `"key"`
* `"chunks"` with keyPath `"ck"`
* `"tags"` with keyPath `"tk"`

---

## **13.3.2 Indexes**

### **TTL index**

If `cfg.indexes.ttlIndex` is true, the primary store gets:

* Index: `"by_expiresAt"` on `"expiresAt"` (non-unique)

This powers `sweep()` and TTL scanning behavior.

### **Tag indexes**

If `cfg.indexes.tagIndex` is true:

* `"meta"` store:

  * `"by_tag"` on `"tags"` (multiEntry)
* `"tags"` store:

  * `"by_tag"` on `"tag"` (non-unique)

> Note
> In the current implementation, tag scanning is performed via the `"tags"` store’s `"by_tag"` index inside `scan({ index: "tag", range: "<tag>" })` (not via `"meta"`).

---

## **13.3.3 Record Shapes (State Snapshots)**

These are **canonical shapes** you can expect to find in each store.

### **Primary KV record (`cfg.store`, default `"kv"`)**

Written in `set()`:

```js
// conceptual shape (fields are conditionally present)
{
  key: string,          // keyPath
  expiresAt: number,    // 0 or epoch ms
  size: number,         // encoded size in bytes

  // inline payload OR chunk list
  value?: ArrayBuffer,  // when not chunked
  chunks?: string[],    // list of chunk keys ("ck:...") when chunked

  // optional payload metadata
  cmp?: "gzip",
  enc?: { alg: "AES-GCM", iv: string },  // base64 IV
  checksum?: number
}
```

Grounding:

* `rec = { key, expiresAt, size: enc.u8.length }`
* inline payload stored as an `ArrayBuffer`
* chunk keys and chunk writes
* optional metadata: `cmp`, `enc`, `checksum`

> Tip
> You may see `typeof rec.value === "string"` checks during reads; this suggests earlier/legacy versions may have stored string payloads, but **this implementation writes ArrayBuffers** for `value`.

---

### **Meta record (`"meta"` store)**

Written in `set()`:

```js
{
  key: string,       // keyPath
  savedAt: number,   // epoch ms
  size: number,      // encoded bytes
  tags: string[]     // normalized tags
}
```

Grounding: `metaS.put({ key, savedAt: Date.now(), size: enc.u8.length, tags })`

---

### **Tag record (`"tags"` store)**

Each tag maps to a composite row:

```js
{
  tk: `${tag}::${key}`,  // keyPath
  key: string,           // the KV key
  tag: string            // the tag itself
}
```

Grounding: `tagS.put({ tk: tag + "::" + key, key, tag })`

---

### **Chunk record (`"chunks"` store)**

Each chunk:

```js
{
  ck: string,        // keyPath, generated like: "ck:<key>:<i>:<rand>"
  data: ArrayBuffer  // bytes for this chunk
}
```

Grounding: `chunkS.put({ ck, data: ...ArrayBuffer... })`

---

# **13.4 Broadcast Events & Message Contract**

## **13.4.1 How messages are emitted**

When enabled, `idbPersistence()` creates a channel:

* `new BroadcastChannel(String(cfg.channel))` (default `"rnr-idb"`)

Messages are posted as:

```js
{
  db: cfg.dbName,
  t: Date.now(),
  ...msg
}
```

Grounding: `_emit = (msg) => postMessage(Object.assign({ db: cfg.dbName, t: Date.now() }, msg))`

---

## **13.4.2 Emitted message types (✅ Confirmed)**

### **`type: "set"`**

Emitted after a successful `set(...)`.

```js
{ type: "set", key: "<key>" }
```

Grounding: `_emit({ type: "set", key })`

---

### **`type: "del"`**

Emitted after `del(key)` completes best-effort cleanup.

```js
{ type: "del", key: "<key>" }
```

Grounding: `_emit({ type: "del", key })`

---

### **`type: "clear"`**

Emitted after `clear()`.

* full clear:

```js
{ type: "clear" }
```

* prefix clear:

```js
{ type: "clear", prefix: "<prefix>" }
```

Grounding: `_emit({ type: "clear" })` and `_emit({ type: "clear", prefix })`

---

### **`type: "sweep"`**

Emitted when `sweep()` removes one or more records:

```js
{ type: "sweep", removed: <number> }
```

Grounding: `if (removed) _emit({ type: "sweep", removed })`

---

## **13.4.3 Listening: `onIDBBroadcast(dbName, handler)`**

`onIDBBroadcast()` is a best-effort helper that:

* returns a cleanup function
* listens only for messages where `m.db === dbName`

```js
const unsubscribe = onIDBBroadcast("rawnode-reactive-cache", (msg) => {
  console.log("IDB event:", msg.type, msg.key ?? msg.prefix ?? "");
});

// later
unsubscribe();
```

Grounding: subscription and cleanup logic

> Warning (Important gotcha)
> `onIDBBroadcast()` always listens on `"rnr-idb"` (hard-coded).
> If you created your driver with a **custom** `opts.channel`, your broadcasts may not be observed by this helper, because the driver can publish on `cfg.channel`, but the subscriber listens on `"rnr-idb"` regardless.

---

# **13.5 Scheduler & Yield Reference (Cheat Sheet)**

## **13.5.1 Global scheduler defaults**

The module maintains a global scheduler config:

* default: `{ mode: "microtask", sliceMs: 7 }`

Configured via:

* `configureIDBScheduler({ mode, sliceMs })`

---

## **13.5.2 Scheduler modes**

| Mode          | Yield mechanism                    | When it yields                                     |
| ------------- | ---------------------------------- | -------------------------------------------------- |
| `"microtask"` | `Promise.resolve()`                | after each slice (fastest, least “breathing room”) |
| `"raf"`       | `requestAnimationFrame`            | between slices (good for UI responsiveness)        |
| `"idle"`      | `requestIdleCallback({ timeout })` | between slices (best-effort background work)       |

Grounding: `_yieldOnce(mode)` selects raf/idle or defaults to `Promise.resolve()`

---

## **13.5.3 Who uses slicing**

Slicing shows up in:

* `_sliceLoop(count, fn, policy)` (core helper)
* chunk writes inside `set()`
* tag writes inside `set()`
* `mget()` loops over keys via `_sliceLoop`
* `mset()` performs a time-budgeted loop with yields

---

# **13.6 Error Semantics Quick Reference**

## **13.6.1 “Best-effort” as a design principle**

Many operations intentionally:

* swallow errors (`catch {}`)
* route errors into `cfg.onError(e)` (default: `console.warn`)

This means **observability is opt-in** via `onError`.

---

## **13.6.2 Checksum mismatch**

`decodeValue(...)` verifies `adler32` when `meta.checksum != null` and throws `"checksum_mismatch"` on failure. (Higher-level operations may catch and return `null`.)

---

## **13.6.3 QuotaExceeded behavior**

`set()` includes a quota handling path:

1. On quota error, run `_progressiveCompaction()`
2. Retry `set()` once (best-effort)

If it still fails, `cfg.onError(e)` receives the error.

---

# **13.7 Maintenance & Introspection Helpers (Quick Catalog)**

These are **free functions** (not methods on the driver).

| Function                                   | Purpose                              | Returns            | Works in SSR / no-IDB?                                      |
| ------------------------------------------ | ------------------------------------ | ------------------ | ----------------------------------------------------------- |
| `estimateIDBUsage()`                       | Estimate origin storage usage/quota  | `{ usage, quota }` | ✅ Returns `{ usage: 0, quota: undefined }` when unavailable |
| `compactIDB(dbName, opts)`                 | Prune orphan chunks + stale tag rows | `{ freed: bytes }` | ✅ returns `{ freed: 0 }` if no IDB                          |
| `sweepExpired(dbName, opts)`               | Delete expired KV records            | `{ removed }`      | ✅ returns `{ removed: 0 }` if no IDB                        |
| `listIDBKeys(dbName, opts)`                | List keys by store/prefix            | `string[]`         | ✅ returns `[]` if no IDB                                    |
| `exportIDBSnapshot(dbName, opts)`          | Export decoded KV values as JSON     | `string`           | ✅ returns `"[]"` if no IDB                                  |
| `importIDBSnapshot(dbName, payload, opts)` | Import snapshot into driver          | `void`             | ✅ no-op if no IDB                                           |
| `onIDBBroadcast(dbName, handler)`          | Cross-tab subscription helper        | `() => void`       | ✅ returns noop unsubscribe if no BC                         |

---

# **13.8 Internal/Test Exports**

## **13.8.1 `__test`**

This module exports:

```js
export const __test = { adler32 };
```

This is intended for tests only (pure, Node-friendly).

---

# **13.9 UMD Note (Declared vs Present)**

The header comment states:

* “ESM primary; tiny UMD footer at bottom.”

✅ **Confirmed:** The provided source is ESM (uses `export ...`).

⚠️ **Needs verification:** In the provided source body we do **not** see a UMD wrapper/footer implementation (no `module.exports`, AMD `define`, or global publish code is present in the excerpted file content).
If your build pipeline appends a UMD footer at publish time, that behavior would live **outside** this file.

---

# **13.10 Summary**

You now have the module’s “source-level contracts” in one place:

* The **actual IDB schema** and record shapes (`kv`, `meta`, `tags`, `chunks`)
* Broadcast message types (`set`, `del`, `clear`, `sweep`) and subscription behavior
* Scheduler semantics and yield behavior for non-blocking operations
* Maintenance helpers and test-only exports (`__test.adler32`)

---

Reply: **“Begin Chapter 14”** to continue.

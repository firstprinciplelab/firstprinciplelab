# **RawNode Reactive Storage — resources/assets/js/reactive/libs/storage.js Documentation**

## **CHAPTER 9 — Debugging & Troubleshooting**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`storage.js` is intentionally **fail-soft**:

* Reads (`get`, `mget`, `scan`) will often **return `null`** instead of throwing when data is missing, expired (TTL), or can’t be decoded.
* Writes (`set`, `mset`) will **best-effort retry** under quota pressure and route failures into an **error sink** (`onError`) instead of crashing the app.
* Cross-tab sync is **best-effort** via `BroadcastChannel`, and is not guaranteed in all environments.


This chapter gives you a **repeatable debugging workflow** and a **Symptom → Cause → Fix** matrix, grounded directly in how the driver behaves at runtime.

---

# **2. Your Observability Toolbox**

## **2.1 The “truth sources” this module exposes**

### **A) `onError` (the primary error sink)**

The driver’s config includes an `onError` callback used to report internal failures (decode errors, transaction errors, quota issues that aren’t recoverable, etc.). The default implementation logs a warning. 

> Tip
> In production apps, always replace `onError` with your own logger that captures:
>
> * `name`, `message`, and stack when available
> * the key being operated on (when you can provide it from your calling context)
> * current storage usage/quota

Example: “verbose logger” wrapper:

```js
import { idbPersistence, estimateIDBUsage } from "./storage.js";

const driver = idbPersistence({
  dbName: "app-cache",
  onError: async (e) => {
    const { usage, quota } = await estimateIDBUsage();
    console.error("[idbPersistence]", {
      name: e?.name,
      message: e?.message,
      stack: e?.stack,
      usage,
      quota,
    });
  },
});
```

### **B) Broadcast messages (cross-tab visibility)**

`idbPersistence()` broadcasts after `set`, `del`, `clear`, and successful `sweep()`. 

The message payload is a plain object shaped like:

```js
{
  db: "<dbName>",      // e.g. "rawnode-reactive-cache"
  t:  <epochMs>,       // Date.now()
  type: "set" | "del" | "clear" | "sweep",
  key?: "<key>",
  prefix?: "<prefix>",
  removed?: <number>
}
```

This is assembled via `Object.assign({ db, t }, msg)` before posting. 

### **C) DevTools inspection (IndexedDB stores + indexes)**

When IndexedDB is available, the schema includes:

* `cfg.store` (default `"kv"`, keyPath `"key"`)
* `"meta"` (keyPath `"key"`)
* `"chunks"` (keyPath `"ck"`)
* `"tags"` (keyPath `"tk"`)
  and optional indexes:
* `"kv"` index: `by_expiresAt` if enabled
* `"meta"` index: `by_tag` (multiEntry)
* `"tags"` index: `by_tag` 

### **D) Maintenance helpers as debugging tools**

These free functions help you *measure*, *list*, *export*, and *repair*:

* `estimateIDBUsage()`
* `listIDBKeys()`
* `exportIDBSnapshot()`
* `sweepExpired()`
* `compactIDB()`
  (See Chapter 5 §“Maintenance & introspection helpers” for full API reference.)

---

# **3. Troubleshooting Matrix (Symptom → Cause → Fix)**

> Note
> The driver strongly prefers returning `null` over throwing on read-path failures. If you’re seeing “silent nulls”, the **first move** is to install a real `onError` and inspect the DB records.

| Symptom                                                                    | Likely Cause                                                                                                           | How to Confirm                                                                                                                                  | Fix                                                                                                                                                                                                               |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `driver.available()` is `false`                                            | You are running in an environment without IndexedDB (SSR, privacy mode, sandbox) and you’re on the **memory fallback** | `available()` returns `false` in the memory driver and the module warns once in console                                                         | Treat persistence as non-durable. If you require persistence, only enable this driver in browser contexts where IndexedDB is available.                                                                           |
| `get(key)` returns `null` even though you previously `set(key)`            | Key expired due to TTL (“soft-evict”)                                                                                  | `kv` record has `expiresAt`, and reads compare it to `Date.now()`; expired returns `null` and schedules a delete                                | Increase TTL, remove TTL, or refresh value before expiry. Run `sweep()`/`sweepExpired()` periodically to remove expired rows.                                                                                     |
| `get(key)` returns `null` but TTL is not set                               | Decode failed (bad JSON, key mismatch, compression mismatch, corrupted chunks)                                         | `get()` wraps decoding in `try/catch`, calls `cfg.onError(e)`, then resolves `null`                                                             | Implement a real `onError`, inspect stored record’s `cmp`, `enc`, `checksum`, and ensure encryption key / codec are consistent across sessions.                                                                   |
| `set()` “works” but later reads fail after enabling encryption             | Encryption key changed or deriveKey doesn’t produce stable key across sessions                                         | Encryption is AES‑GCM and depends on `cfg.crypto.key` or `cfg.crypto.deriveKey`; decryption failure leads to decode failure and `null` on reads | Ensure you supply a stable `CryptoKey` (or a stable deriveKey implementation). **Do not rotate keys** without migration.                                                                                          |
| Compression is enabled but data doesn’t shrink / export shows weird values | Compression only happens if `CompressionStream` exists *and* payload is > 64 bytes                                     | Compression is gated by feature detection and a size threshold                                                                                  | Don’t assume compression happened. Verify `rec.cmp === "gzip"` in DevTools.                                                                                                                                       |
| Frequent `QuotaExceededError` / “Quota” errors during `set()`              | Storage is full, and compaction wasn’t enough                                                                          | `set()` catches quota errors, runs `_progressiveCompaction()`, then retries once                                                                | Call `estimateIDBUsage()`, run `compactIDB()` and/or delete old prefixes. Reduce payload sizes (chunking/compression), or increase TTL sweeps.                                                                    |
| `clear(prefix)` doesn’t seem to free space                                 | Prefix-clear deletes records + meta, but leaves tag rows and chunk rows behind                                         | Prefix clear deletes only from `cfg.store` and `meta` and does not clear `chunks`                                                               | Run `compactIDB()` (or trigger quota compaction). Consider deleting by enumerating keys and calling `del()` if you need cleaner semantics.                                                                        |
| Deleting keys doesn’t reduce IDB size                                      | `del(key)` doesn’t remove chunk rows for that key                                                                      | `del()` removes the main record and tag rows via meta, but does not touch the `chunks` store                                                    | Run `compactIDB()` occasionally to prune orphan chunks (designed behavior).                                                                                                                                       |
| `onIDBBroadcast()` never fires                                             | `BroadcastChannel` unsupported, or channel mismatch                                                                    | `onIDBBroadcast` bails if not supported and always listens on `"rnr-idb"`                                                                       | Ensure the environment supports `BroadcastChannel`. If you changed `idbPersistence({ channel })`, note that `onIDBBroadcast` does **not** use that custom name—use `"rnr-idb"` or roll your own channel listener. |
| `scan({ index:"tag" })` returns fewer rows than expected                   | Expired items are soft-evicted during scan, and decode failures are skipped                                            | `doGet` in scan deletes expired records and returns `null`                                                                                      | Treat scan as “live view”. Sweep/compact first for consistency. Always handle missing rows.                                                                                                                       |
| `withTxn()` doesn’t return the value from your callback                    | Driver commits transaction and resolves with no value                                                                  | `withTxn` resolves on `tx.oncomplete` and ignores callback return value                                                                         | Use `withTxn` for side effects only. If you need a returned value, capture it externally (e.g. set a variable), or perform a separate read.                                                                       |
| `exportIDBSnapshot()` produces `{ value: null }` entries                   | Decode failed (including compressed/encrypted values) and snapshot intentionally tolerates decode errors               | Snapshot wraps decode in try/catch and keeps `val` as `null` on failures                                                                        | For reliable export, store JSON-only (no encryption/compression), or export at the application layer (re-read via `driver.get` and serialize yourself).                                                           |

---

# **4. Debugging “Unexpected null” Reads**

## **4.1 The three `null` categories**

When `driver.get(key)` returns `null`, it means **one of**:

1. **Not found** (no record)
2. **Expired** (TTL soft-evicted)
3. **Decode failure** (cannot decode payload)

### **A) Expired (soft eviction)**

If `expiresAt` is set and `Date.now() >= expiresAt`, `get()` returns `null` and schedules a delete of the main record later. 

> Warning
> The scheduled delete removes only from the primary store (`cfg.store`). It does **not** clean up `meta`, `tags`, or `chunks`. Plan to run `compactIDB()` periodically to reclaim space.

### **B) Decode failure (silent null with `onError`)**

All decode and reassembly is wrapped; on error it calls `cfg.onError(e)` and resolves `null`. 

**What to do immediately:**

```js
const driver = idbPersistence({
  dbName: "app-cache",
  onError: (e) => console.error("IDB decode/write error:", e),
});

const value = await driver.get("some:key");
if (value === null) {
  console.warn("missing/expired/undecodable");
}
```

## **4.2 The fastest “ground truth check”: inspect the record**

In DevTools → Application → IndexedDB:

* Open your DB (`dbName`)
* Inspect the `kv` (or your custom `store`) record for the key
* Look for fields:

  * `expiresAt`
  * `cmp` (`"gzip"` means compressed)
  * `enc` (`{ alg:"AES-GCM", iv:"..." }` means encrypted)
  * `checksum`
  * `chunks` array (chunk IDs)

These fields directly determine the decode pipeline. 

---

# **5. Cross-Tab Debugging (BroadcastChannel)**

## **5.1 Subscribe and log everything**

```js
import { onIDBBroadcast } from "./storage.js";

const off = onIDBBroadcast("rawnode-reactive-cache", (msg) => {
  console.log("[idb broadcast]", msg);
});

// later:
// off();
```

This listens on the hard-coded `"rnr-idb"` channel and filters by `msg.db === dbName`. 

## **5.2 What broadcasts mean (and what they don’t)**

Broadcasts are emitted for:

* `set(key)` after commit 
* `del(key)` after delete attempt 
* `clear()` or `clear(prefix)` after completion 
* `sweep()` only if something was removed (driver-internal sweep) *(see Chapter 5 for full sweep implementation)*

Broadcasts are **not** emitted for:

* silent TTL eviction during reads (`get()` returning null)
* compaction (`compactIDB` / `_progressiveCompaction`)
* prefix clear’s internal per-record deletes (only the final `{ type:"clear", prefix }` message)

> Tip
> Use broadcasts as “state-change hints”, not as a reliable replication channel.

---

# **6. Quota Pressure, Space Leaks, and Repair**

This driver intentionally optimizes for **fast writes** and **non-blocking UI**, which means cleanup is sometimes deferred and handled by compaction.

## **6.1 What `set()` does on quota errors**

On `QuotaExceededError` (or messages containing “Quota”), `set()` runs `_progressiveCompaction()` and retries **one time**. 

## **6.2 Why space doesn’t drop after deletes**

* `del()` does not remove chunk rows (orphans accumulate)
* prefix `clear(prefix)` does not clear chunks and does not remove tag rows (orphans accumulate)

This is expected and is why compaction exists.

## **6.3 Manual repair playbook**

```js
import { estimateIDBUsage, compactIDB, sweepExpired } from "./storage.js";

console.log(await estimateIDBUsage()); // usage/quota estimate

console.log(await sweepExpired("rawnode-reactive-cache")); // deletes expired rows in "kv"
console.log(await compactIDB("rawnode-reactive-cache"));   // prunes orphan chunks + stale tag rows
```

> Warning
> `sweepExpired()` operates on the store named `"kv"` (hard-coded). If you configured `idbPersistence({ store: "somethingElse" })`, `sweepExpired()` will **not** clean that store. 

---

# **7. Snapshot Export/Import Debugging**

## **7.1 What `exportIDBSnapshot()` is *actually* good for**

* Capturing a **best-effort JSON dump** of key/value pairs
* Debugging “what keys exist” and “are values decodable”

However, snapshot export is **decode-tolerant**: if decode fails, it may emit `{ key, value: null }` rather than throwing. 

> Note
> Snapshot export reads from `"kv"` and `"chunks"` stores explicitly. If your driver uses a custom `store` name, export won’t see it. 

## **7.2 Import doesn’t restore metadata**

`importIDBSnapshot()` replays the dump via `driver.mset` and does not restore TTL/tags/meta. 

If you depend on TTL/tags, treat snapshot import as **value-only restore**.

---

# **8. SSR/Node/Test Troubleshooting**

## **8.1 Recognizing the memory fallback**

The memory fallback:

* Logs a warning once
* Returns `available() === false`
* Implements `get/set/has/del/clear/mget/mset/scan/sweep` in-memory only

This is great for SSR safety and unit tests, but it is **not persistence**.

## **8.2 Checksum debugging in tests**

If you’re diagnosing corruption or mismatched reassembly, the module exposes an internal test helper:

* `__test.adler32(u8)` 

You can use it in Node-friendly tests to validate that what you wrote matches what you reassembled.

---

# **9. Summary**

When debugging `storage.js`, the fastest path is:

1. **Add a real `onError`** so decode failures stop being “mysterious nulls”. 
2. **Inspect records in DevTools** for `expiresAt`, `cmp`, `enc`, `checksum`, and `chunks`. 
3. **Use broadcasts** to see cross-tab writes/deletes, but don’t treat them as guaranteed. 
4. **Repair storage pressure** using `sweepExpired()` + `compactIDB()`, especially since deletes and prefix clears can leave orphaned rows by design. 

---

Reply: “Begin Chapter 10” to continue.

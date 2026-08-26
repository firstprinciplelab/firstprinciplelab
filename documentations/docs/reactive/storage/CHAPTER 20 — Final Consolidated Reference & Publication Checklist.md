# **RawNode Reactive — `resources/assets/js/reactive/libs/storage.js` Documentation**

## **CHAPTER 20 — Final Consolidated Reference & Publication Checklist**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **20.1 Chapter Purpose**

This final chapter condenses the full `storage.js` documentation into a **publish-ready reference sheet**.

Use this chapter when you need to quickly answer:

* What does the module export?
* Which API should I use?
* What does each method do?
* What are the safest production defaults?
* What are the known edge cases?
* What should I verify before release?

This chapter does not introduce new APIs. It is a final, implementation-faithful summary of the module documented throughout Chapters 1–19.

---

# **20.2 Module Identity**

```txt
Module name: RawNode Reactive Storage
Module path: resources/assets/js/reactive/libs/storage.js
Primary role: IndexedDB-backed persistence and cache driver
Dependency model: zero-dependency, browser-native APIs
Primary export style: ESM
Legacy compatibility: default export = createIDBDriver
```

`storage.js` provides two persistence layers:

1. **Legacy layer**

   * `createIDBDriver()`
   * default export
   * minimal `save()` / `load()`

2. **Modern layer**

   * `idbPersistence()`
   * full cache/persistence driver
   * TTL, tags, chunking, scanning, sweeping, maintenance utilities, optional compression/encryption, best-effort broadcast

---

# **20.3 Canonical Import Map**

```js
import createIDBDriver, {
  configureIDBScheduler,
  idbPersistence,
  estimateIDBUsage,
  compactIDB,
  sweepExpired,
  listIDBKeys,
  exportIDBSnapshot,
  importIDBSnapshot,
  onIDBBroadcast,
  __test,
} from "./storage.js";
```

## **20.3.1 What each import is for**

| Import                  | Use it when                                                      |
| ----------------------- | ---------------------------------------------------------------- |
| `createIDBDriver`       | You need the old `save/load` API                                 |
| `configureIDBScheduler` | You want to tune cooperative scheduling globally                 |
| `idbPersistence`        | You want the modern persistence/cache driver                     |
| `estimateIDBUsage`      | You want origin storage usage/quota estimates                    |
| `compactIDB`            | You want to clean orphan chunks and stale tags                   |
| `sweepExpired`          | You want to delete expired records from the default `"kv"` store |
| `listIDBKeys`           | You want to inspect keys by store/prefix                         |
| `exportIDBSnapshot`     | You want a best-effort JSON export                               |
| `importIDBSnapshot`     | You want to import a simple key/value snapshot                   |
| `onIDBBroadcast`        | You want the built-in broadcast listener helper                  |
| `__test`                | You are testing the internal checksum helper                     |

> Tip
> For new code, start with `idbPersistence()`. Use `createIDBDriver()` only for legacy compatibility.

---

# **20.4 One-Page API Surface**

## **20.4.1 Public exports**

| Export                                     | Kind     | Main purpose                         |
| ------------------------------------------ | -------- | ------------------------------------ |
| `configureIDBScheduler(policy)`            | Function | Configure module-level time slicing  |
| `createIDBDriver(cfg)`                     | Function | Legacy minimal IndexedDB driver      |
| `default`                                  | Function | Alias of `createIDBDriver`           |
| `idbPersistence(opts)`                     | Function | Modern persistence driver            |
| `estimateIDBUsage()`                       | Function | Estimate origin storage usage/quota  |
| `compactIDB(dbName, opts)`                 | Function | Compact orphan chunks and stale tags |
| `sweepExpired(dbName, opts)`               | Function | Delete expired default-store records |
| `listIDBKeys(dbName, opts)`                | Function | List keys by store/prefix            |
| `exportIDBSnapshot(dbName, opts)`          | Function | Export best-effort JSON snapshot     |
| `importIDBSnapshot(dbName, payload, opts)` | Function | Import key/value snapshot            |
| `onIDBBroadcast(dbName, handler)`          | Function | Subscribe to broadcast messages      |
| `__test`                                   | Object   | Test-only checksum access            |

---

## **20.4.2 Modern driver methods**

```js
const cache = idbPersistence();

await cache.get(key);
await cache.set(key, value, meta);
await cache.has(key);
await cache.del(key);
await cache.clear(prefix);
await cache.mget(keys);
await cache.mset(entries);
await cache.scan(opts);
await cache.sweep(now);
await cache.close();

cache.available();

await cache.withTxn(fn, mode);
```

| Method                  |  Reads? |    Writes? |  TTL-aware? | Notes                                                 |
| ----------------------- | ------: | ---------: | ----------: | ----------------------------------------------------- |
| `get(key)`              |       ✅ |  Sometimes |           ✅ | Expired records return `null`                         |
| `set(key, value, meta)` |       — |          ✅ | Creates TTL | Best-effort write                                     |
| `has(key)`              |       ✅ |          ❌ |           ❌ | Raw key existence only                                |
| `del(key)`              |       ❌ |          ✅ |         N/A | Does not remove chunks                                |
| `clear(prefix?)`        |       ❌ |          ✅ |         N/A | Full clear wipes core stores; prefix clear is partial |
| `mget(keys)`            |       ✅ |  Sometimes |           ✅ | Calls `get()` repeatedly                              |
| `mset(entries)`         |       ❌ |          ✅ | Creates TTL | Calls `set()` repeatedly; not atomic                  |
| `scan(opts)`            |       ✅ |  Sometimes |           ✅ | Streams rows via `onChunk()`                          |
| `sweep(now?)`           |       ❌ |          ✅ |           ✅ | Deletes expired primary records                       |
| `close()`               |       ❌ | Connection |         N/A | Closes active DB connection                           |
| `available()`           |       ❌ |          ❌ |         N/A | Returns IndexedDB availability flag                   |
| `withTxn(fn, mode)`     | Depends |    Depends |      Manual | Low-level transaction access                          |

---

# **20.5 Default Configuration Reference**

`idbPersistence()` shallow-merges user options over these defaults:

```js
{
  dbName: "rawnode-reactive-cache",
  version: 1,
  store: "kv",
  extraStores: [],

  indexes: {
    ttlIndex: true,
    tagIndex: true,
  },

  payload: {
    maxChunkBytes: 512 * 1024,
    useCompression: false,
    useEncryption: false,
  },

  codec: {
    serialize: JSON.stringify,
    deserialize: JSON.parse,
  },

  crypto: {
    key: null,
    ivBytes: 12,
  },

  scheduler: {
    mode: "microtask",
    sliceMs: 7,
  },

  channel: "rnr-idb",

  onError(error) {
    console.warn("[idb]", error?.name || "Error", error?.message || error);
  },
}
```

> Warning
> The merge is shallow. If you pass `payload: { useCompression: true }`, you replace the whole default payload object. Include all nested defaults you still need.

---

# **20.6 Production Presets**

## **20.6.1 General-purpose cache preset**

```js
import {
  configureIDBScheduler,
  idbPersistence,
} from "./storage.js";

configureIDBScheduler({
  mode: "raf",
  sliceMs: 6,
});

export const cache = idbPersistence({
  dbName: "rawnode-reactive-cache",
  version: 1,
  store: "kv",

  indexes: {
    ttlIndex: true,
    tagIndex: true,
  },

  payload: {
    maxChunkBytes: 512 * 1024,
    useCompression: false,
    useEncryption: false,
  },

  scheduler: {
    mode: "raf",
    sliceMs: 6,
  },

  channel: "rnr-idb",

  onError(error) {
    console.warn("[storage]", error?.name, error?.message);
  },
});
```

Use this for most RawNode Reactive apps.

---

## **20.6.2 Large JSON cache preset**

```js
import { idbPersistence } from "./storage.js";

export const largeCache = idbPersistence({
  dbName: "rawnode-large-cache",

  payload: {
    maxChunkBytes: 1024 * 1024,
    useCompression: true,
    useEncryption: false,
  },

  scheduler: {
    mode: "idle",
    sliceMs: 10,
  },
});
```

Use with:

```js
await largeCache.set("big:dataset", dataset, {
  compress: true,
  ttl: 10 * 60_000,
  tags: ["dataset"],
});
```

---

## **20.6.3 Snapshot-friendly preset**

```js
import { idbPersistence } from "./storage.js";

export const snapshotFriendlyCache = idbPersistence({
  dbName: "snapshot-friendly-cache",

  payload: {
    maxChunkBytes: 0,
    useCompression: false,
    useEncryption: false,
  },

  codec: {
    serialize: (value) => JSON.stringify(value),
    deserialize: (text) => JSON.parse(String(text)),
  },
});
```

Use this when `exportIDBSnapshot()` needs to decode values reliably.

---

## **20.6.4 Encrypted cache preset**

```js
import { idbPersistence } from "./storage.js";

const key = await crypto.subtle.generateKey(
  { name: "AES-GCM", length: 256 },
  false,
  ["encrypt", "decrypt"]
);

export const encryptedCache = idbPersistence({
  dbName: "encrypted-cache",

  payload: {
    maxChunkBytes: 512 * 1024,
    useCompression: false,
    useEncryption: true,
  },

  crypto: {
    key,
    ivBytes: 12,
  },

  channel: "",
});
```

> Warning
> Encryption is best-effort. Verify raw records include `enc.alg === "AES-GCM"` before relying on it.

---

# **20.7 Method Contract Cards**

## **20.7.1 `get(key)`**

```js
const value = await cache.get("some:key");
```

Returns:

* decoded value
* `null` for missing
* `null` for expired
* `null` for decode/checksum/crypto failures

Best use:

```js
const value = await cache.get(key);

if (value == null) {
  // refetch or recompute
}
```

---

## **20.7.2 `set(key, value, meta)`**

```js
await cache.set("some:key", value, {
  ttl: 60_000,
  tags: ["group"],
  compress: true,
});
```

Stores value with optional:

* TTL
* tags
* compression request

Important:

* compression requires driver-level `payload.useCompression: true`
* encryption is driver-level, not per-write
* write failures are often routed to `onError`

---

## **20.7.3 `has(key)`**

```js
const exists = await cache.has("some:key");
```

Checks raw key existence only.

> Warning
> `has()` does not check TTL. Use `get()` for TTL-aware checks.

---

## **20.7.4 `del(key)`**

```js
await cache.del("some:key");
```

Deletes:

* primary record
* meta row
* known tag rows, best-effort

Does not delete:

* chunk rows

Use compaction for orphan chunks.

---

## **20.7.5 `clear(prefix?)`**

```js
await cache.clear();       // full clear
await cache.clear("api:"); // prefix clear
```

Full clear wipes:

* primary store
* `meta`
* `tags`
* `chunks`

Prefix clear deletes:

* matching primary records
* matching meta records, best-effort

Prefix clear may leave:

* tag rows
* chunk rows

---

## **20.7.6 `mget(keys)`**

```js
const values = await cache.mget(["a", "b", "c"]);
```

Returns values in the same order.

```js
// values[0] belongs to "a"
// values[1] belongs to "b"
// values[2] belongs to "c"
```

---

## **20.7.7 `mset(entries)`**

```js
await cache.mset([
  ["a", 1],
  ["b", 2, { ttl: 60_000 }],
  ["c", 3, { tags: ["numbers"] }],
]);
```

Important:

* not atomic
* calls `set()` per entry
* each entry may emit its own broadcast

---

## **20.7.8 `scan(opts)`**

```js
await cache.scan({
  prefix: "api:",
  limit: 100,
  onChunk(rows) {
    console.log(rows);
  },
});
```

Rows are delivered through `onChunk()`.

`scan()` does not return an array.

---

## **20.7.9 `sweep(now?)`**

```js
const removed = await cache.sweep();
```

Deletes expired primary records.

Does not clean:

* `meta`
* `tags`
* `chunks`

Use `compactIDB()` for auxiliary cleanup.

---

## **20.7.10 `withTxn(fn, mode)`**

```js
let record = null;

await cache.withTxn((tx) => new Promise((resolve) => {
  const req = tx.objectStore("kv").get("some:key");

  req.onsuccess = () => {
    record = req.result || null;
    resolve();
  };

  req.onerror = () => resolve();
}), "readonly");
```

Use for diagnostics and low-level access.

Keep callbacks short.

---

# **20.8 Event Contract Reference**

When `BroadcastChannel` is available and `channel` is truthy, driver mutations emit messages.

## **20.8.1 Message base**

```js
{
  db: "rawnode-reactive-cache",
  t: 1710000000000,
  type: "set"
}
```

## **20.8.2 Event types**

| Type    | Shape                              | Emitted by                     |
| ------- | ---------------------------------- | ------------------------------ |
| `set`   | `{ db, t, type:"set", key }`       | `set()`                        |
| `del`   | `{ db, t, type:"del", key }`       | `del()`                        |
| `clear` | `{ db, t, type:"clear" }`          | `clear()`                      |
| `clear` | `{ db, t, type:"clear", prefix }`  | `clear(prefix)`                |
| `sweep` | `{ db, t, type:"sweep", removed }` | `sweep()` when records removed |

## **20.8.3 Recommended listener**

```js
const bc = new BroadcastChannel("rnr-idb");

bc.addEventListener("message", (event) => {
  const msg = event.data;

  if (!msg || msg.db !== "rawnode-reactive-cache") return;

  console.log("storage event:", msg.type, msg);
});
```

> Note
> Prefer direct `BroadcastChannel` usage for production listeners because the native payload is exposed as `event.data`.

---

# **20.9 Error Semantics Summary**

`storage.js` is **cache-oriented**, so it often prefers “keep the app running” over throwing.

## **20.9.1 Read path**

| Situation                    | Result                     |
| ---------------------------- | -------------------------- |
| Missing key                  | `null`                     |
| Expired key                  | `null`                     |
| Decode failure               | `null` + `onError`         |
| Checksum mismatch            | `null` + `onError`         |
| Crypto/decompression failure | Usually `null` + `onError` |
| IDB open/transaction failure | May reject                 |

## **20.9.2 Write path**

| Situation               | Result                         |
| ----------------------- | ------------------------------ |
| Normal write            | resolves                       |
| Compression unsupported | stores uncompressed            |
| Encryption failure      | may store unencrypted          |
| Quota error             | compacts + retries once        |
| Unrecoverable error     | calls `onError`; may not throw |

## **20.9.3 Operational rule**

```txt
Always treat storage as a cache.
Always handle null reads.
Always attach onError.
Always provide a refetch/recompute path.
```

---

# **20.10 Known Implementation Constraints**

These constraints are important enough to keep visible in final publication.

## **20.10.1 Maintenance helpers assume default store names**

Several helpers assume `"kv"`:

* `compactIDB()`
* `sweepExpired()`
* `exportIDBSnapshot()`

Use `store: "kv"` unless you have custom tooling.

---

## **20.10.2 `exportIDBSnapshot()` is best-effort**

Snapshot export works best for:

* small values
* inline values
* JSON-compatible values
* uncompressed values
* unencrypted values
* non-chunked values

It may produce `value: null` for:

* chunked values
* compressed values
* encrypted values
* values requiring the internal decode pipeline

---

## **20.10.3 `onIDBBroadcast()` helper has an event-shape caveat**

The helper checks the message object directly.

Native browser listeners usually receive a `MessageEvent` with payload under `event.data`.

Prefer direct `BroadcastChannel` use when reliability matters.

---

## **20.10.4 `crypto.deriveKey()` receives an empty string**

The driver calls:

```js
deriveKey("")
```

Do not expect it to receive a user-entered passphrase.

Use a precomputed `CryptoKey` or close over secrets in your own function.

---

## **20.10.5 Prefix clear leaves auxiliary debris**

`clear(prefix)` can leave:

* stale tag rows
* orphan chunk rows

Run `compactIDB()` periodically if prefix clears are common.

---

# **20.11 Recommended Production Lifecycle**

## **20.11.1 App startup**

```js
import {
  configureIDBScheduler,
  sweepExpired,
} from "./storage.js";

configureIDBScheduler({
  mode: "raf",
  sliceMs: 6,
});

await sweepExpired("rawnode-reactive-cache");
```

---

## **20.11.2 During app runtime**

Use storage as cache:

```js
const hit = await cache.get(key);

if (hit != null) {
  return hit;
}

const fresh = await loader();

await cache.set(key, fresh, {
  ttl: 60_000,
  tags: ["api"],
});

return fresh;
```

---

## **20.11.3 During logout/session reset**

```js
await cache.clear("session:");
await cache.clear("user:");
await cache.clear("hydration:");
```

Then optionally:

```js
import { compactIDB } from "./storage.js";

compactIDB("rawnode-reactive-cache").catch(() => {});
```

---

## **20.11.4 During diagnostics**

```js
import {
  estimateIDBUsage,
  listIDBKeys,
  exportIDBSnapshot,
} from "./storage.js";

console.log(await estimateIDBUsage());

console.log(await listIDBKeys("rawnode-reactive-cache", {
  store: "kv",
  prefix: "api:",
  limit: 100,
}));

console.log(await exportIDBSnapshot("rawnode-reactive-cache", {
  prefix: "api:",
  limitBytes: 100_000,
}));
```

---

## **20.11.5 During shutdown/teardown**

```js
await cache.close();
```

---

# **20.12 Final Quality Gate**

This documentation set satisfies the requested production-grade requirements:

| Requirement                      | Status |
| -------------------------------- | -----: |
| Chaptered Markdown style         |      ✅ |
| One chapter per response         |      ✅ |
| Prominent title/header           |      ✅ |
| Table of contents / navigation   |      ✅ |
| Quick start                      |      ✅ |
| Full API reference               |      ✅ |
| Options tables                   |      ✅ |
| Recipes / real-world patterns    |      ✅ |
| Troubleshooting matrix           |      ✅ |
| Performance section              |      ✅ |
| Security/safety section          |      ✅ |
| Compatibility section            |      ✅ |
| FAQ                              |      ✅ |
| Reference appendix               |      ✅ |
| Code-truth edge cases called out |      ✅ |
| No invented storage APIs         |      ✅ |
| Copy/paste examples              |      ✅ |

---

# **20.13 Final Publication Checklist**

Before publishing these docs:

* [ ] Confirm the module path is displayed exactly as:

  * `resources/assets/js/reactive/libs/storage.js`
* [ ] Confirm code examples import from the correct relative path for your docs site.
* [ ] Confirm whether your published build adds a UMD/global footer; the provided source is ESM.
* [ ] Confirm whether you want to expose `__test` in public docs or mark it as test-only/internal.
* [ ] Confirm whether snapshot export limitations should be listed as “Known limitations” in release notes.
* [ ] Confirm whether the `onIDBBroadcast()` event-shape caveat should be fixed in source or documented as-is.
* [ ] Confirm whether maintenance helpers should be extended to accept custom primary store names.
* [ ] Confirm whether encryption failure should remain best-effort or become strict in a future release.

---

# **20.14 Closing Summary**

`storage.js` is a strong production cache module when used according to its real contract:

```txt
idbPersistence() for modern cache persistence
createIDBDriver() for legacy save/load compatibility
TTL for freshness
tags for grouping
prefixes for namespaces
scan() for streaming reads
sweep() for expired primary records
compactIDB() for orphan cleanup
onError for observability
BroadcastChannel for best-effort cross-tab hints
memory fallback for SSR/no-IDB safety
```

The correct mental model is:

```txt
This is not a server database.
This is not secure deletion.
This is not guaranteed encrypted storage.
This is not atomic multi-key persistence.

It is a zero-dependency, browser-native, IndexedDB-backed,
cache-oriented persistence driver built for RawNode Reactive apps.
```

Used with that model, it is predictable, ergonomic, and production-ready.

---

# **CHAPTER 20 COMPLETE**

Reply: **“Begin Chapter 21”** to continue.

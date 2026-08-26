# **RawNode Reactive — storage.js Documentation**

## **CHAPTER 14 — Legacy Compatibility, Migration & Operational Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **14.1 Purpose of This Chapter**

`storage.js` deliberately ships **two persistence layers**:

1. **`createIDBDriver()` (legacy)** — minimal, older contract: `save()` + `load()`
2. **`idbPersistence()` (modern)** — feature-complete driver: TTL, tags, chunking, compression/encryption, scanning, cross‑tab broadcast, etc.

If you’re upgrading an existing RawNode Reactive app (or you have old persisted data in production), you need a clear plan for:

* **Which driver you’re using**
* **How to migrate data safely**
* **What operational cleanup/compaction looks like**
* **What “best effort” helpers do (and don’t do)**

This chapter is that plan. 

---

# **14.2 Legacy vs Modern Driver: What Actually Changes**

## **14.2.1 At-a-glance comparison (✅ Confirmed)**

| Capability      | `createIDBDriver()` (legacy)                          | `idbPersistence()` (modern)                                          |
| --------------- | ----------------------------------------------------- | -------------------------------------------------------------------- |
| Primary goal    | Persist a single snapshot (simple key/value)          | Full persistence engine for cache/resources                          |
| API             | `save(key, value)` / `load(key)`                      | `get/set/has/del/clear/mget/mset/scan/sweep/close/available/withTxn` |
| Encoding        | **No codec** (IDB structured clone stores raw values) | **Codec-based** (default JSON serialize/deserialize)                 |
| TTL             | ❌                                                     | ✅ (soft-evict on read + sweep support)                               |
| Tags            | ❌                                                     | ✅ (`meta.tags` + `tags` store)                                       |
| Large payloads  | ❌                                                     | ✅ chunk store (`chunks`)                                             |
| Compression     | ❌                                                     | ✅ (gzip via `CompressionStream`, best-effort)                        |
| Encryption      | ❌                                                     | ✅ (AES-GCM via WebCrypto, best-effort)                               |
| Cross-tab       | ❌                                                     | ✅ (BroadcastChannel, best-effort)                                    |
| No-IDB fallback | In-memory stub                                        | In-memory driver with similar API                                    |

> Note
> The legacy driver stores whatever IndexedDB can structured-clone (including `Map`, `Date`, etc.).
> The modern driver defaults to JSON, which **cannot** preserve many structured-clone types unless you provide a custom `codec`. 

---

# **14.3 Migration: From `createIDBDriver()` → `idbPersistence()`**

## **14.3.1 Migration mapping table (✅ Confirmed)**

| Legacy             | Modern                   | Notes                                                      |
| ------------------ | ------------------------ | ---------------------------------------------------------- |
| `save(key, value)` | `set(key, value, meta?)` | Modern supports TTL/tags/compress.                         |
| `load(key)`        | `get(key)`               | Modern returns `null` on expired or decode failure.        |
| *(no equivalent)*  | `scan()`                 | Use for exporting/iterating values without pre-known keys. |
| *(no equivalent)*  | `sweep()`                | Removes expired records by TTL index or scan fallback.     |

---

## **14.3.2 Minimal one-time migration script (browser)**

This script:

* Lists keys from the legacy store
* Loads each value with `createIDBDriver().load()`
* Writes it into the modern DB via `idbPersistence().set()`

```js
import createIDBDriver, { idbPersistence, listIDBKeys } from "./storage.js";

export async function migrateLegacyToModern({
  legacyDbName = "rnr-cache",
  legacyStoreName = "reactiveMap",
  modernDbName = "rawnode-reactive-cache",
  modernStore = "kv", // default; shown explicitly
  keyPrefix = "",     // optional namespace for migrated keys
} = {}) {
  // 1) Read legacy data
  const legacy = createIDBDriver({ dbName: legacyDbName, storeName: legacyStoreName });

  // listIDBKeys can scan ANY store by name
  const keys = await listIDBKeys(legacyDbName, {
    store: legacyStoreName,
  });

  // 2) Write into modern persistence
  const modern = idbPersistence({
    dbName: modernDbName,
    store: modernStore,
  });

  let moved = 0;
  for (const key of keys) {
    const val = await legacy.load(key);
    if (val !== null) {
      const newKey = keyPrefix ? `${keyPrefix}${key}` : key;
      await modern.set(String(newKey), val);
      moved++;
    }
  }

  await modern.close();
  return { moved, total: keys.length };
}
```

✅ Confirmed behaviors this relies on:

* `createIDBDriver({ dbName, storeName })` exists and exposes `load()`/`save()` 
* `listIDBKeys(dbName, { store })` scans keys and returns strings 
* `idbPersistence({ dbName, store })` exists and exposes `set()`/`close()` 

---

## **14.3.3 The big migration gotcha: JSON codec vs structured clone**

### ✅ Confirmed: `idbPersistence()` defaults to JSON

By default, values go through:

* `serialize: JSON.stringify(v)`
* `deserialize: JSON.parse(s)` 

That means these legacy values will not roundtrip cleanly:

* `Map`, `Set` (become `{}` or arrays if you manually convert)
* `Date` (becomes a string)
* `RegExp` (becomes `{}`)
* `undefined` (dropped)
* cyclic objects (throws in stringify)
* functions (dropped)

### Recommended migration strategy

* If your legacy values are plain JSON-compatible objects: migrate directly (script above).
* If your legacy values use structured clone types: **transform them** during migration.

Example: Convert `Map` → array entries:

```js
function normalizeForJson(v) {
  if (v instanceof Map) return { __type: "Map", entries: [...v.entries()] };
  if (v instanceof Set) return { __type: "Set", values: [...v.values()] };
  if (v instanceof Date) return { __type: "Date", iso: v.toISOString() };
  return v;
}

// In your migration loop:
await modern.set(String(newKey), normalizeForJson(val));
```

> Tip
> If you need perfect fidelity (including `Map`/`Date`), provide a custom `codec` to `idbPersistence()` so the persisted format matches your domain model. The module explicitly supports `opts.codec.serialize`/`deserialize`. 

---

# **14.4 Operational Reality: Chunk & Tag Cleanup Is Not Automatic**

This section is about what happens *over weeks/months* in production.

## **14.4.1 Chunked values can create orphaned chunks (✅ Confirmed)**

When `set()` stores a large payload, it splits it into chunk records inside the `"chunks"` store, referenced by `rec.chunks`. 

However:

* `del(key)` deletes from the main store + meta/tags **but does not remove chunks** for that key. 
* `set(key, ...)` overwriting a chunked value **does not delete old chunks** first (so older chunk blobs can become orphaned). 

### What this means

You should treat compaction as a normal maintenance operation if you store large values.

---

## **14.4.2 Prefix `clear(prefix)` can leave tag debris (✅ Confirmed)**

* Full `clear()` wipes `kv`, `meta`, `tags`, `chunks`. 
* But `clear(prefix)` only cursor-deletes from `kv` and tries to delete `meta` entries; it explicitly leaves tags as “best effort” / skipped. 

So prefix clearing is fast and safe, but it may require cleanup later.

---

# **14.5 Quota, Compaction, and “Self-Healing” Behavior**

## **14.5.1 What happens on QuotaExceededError (✅ Confirmed)**

If `set()` fails with a quota-style error:

* It runs `_progressiveCompaction()` (expired sweep + stale tag pruning + orphan chunk pruning)
* Then retries `set()` **once**. 

This is best-effort, and any step may fail silently.

---

## **14.5.2 What you should schedule in production**

A solid baseline:

1. **Periodic TTL cleanup**

   * Use `driver.sweep()` or `sweepExpired(dbName)`.

2. **Occasional compaction**

   * Use `compactIDB(dbName)` to prune orphan chunks and tag rows without meta.

### Example: low-impact daily maintenance

```js
import { idbPersistence, sweepExpired, compactIDB } from "./storage.js";

export function startStorageMaintenance({
  dbName = "rawnode-reactive-cache",
  sweepEveryMs = 6 * 60 * 60 * 1000,   // every 6 hours
  compactEveryMs = 24 * 60 * 60 * 1000 // daily
} = {}) {
  const sweepTimer = setInterval(() => {
    sweepExpired(dbName).catch(() => {});
  }, sweepEveryMs);

  const compactTimer = setInterval(() => {
    compactIDB(dbName).catch(() => {});
  }, compactEveryMs);

  return () => {
    clearInterval(sweepTimer);
    clearInterval(compactTimer);
  };
}
```

✅ `sweepExpired()` and `compactIDB()` are exported free functions. 

> Warning
> If you store large chunked values and never compact, storage usage can grow even if you delete/overwrite keys (due to orphan chunk blobs). This is an expected consequence of the current implementation. 

---

# **14.6 Snapshots: Export/Import and Their Practical Limits**

## **14.6.1 What `exportIDBSnapshot()` is designed to do**

* Iterates `"kv"` records
* Applies:

  * prefix filtering
  * a JSON size budget (`limitBytes`)
* Returns a JSON string of `[{ key, value }, ...]`. 

## **14.6.2 Important limitation (✅ Confirmed by source)**

`exportIDBSnapshot()` *attempts* to call `decodeValue(...)` when it needs to decode non-trivial payloads (compressed/encrypted/chunked)…
…but `decodeValue` is defined **inside** `idbPersistence()` and is not a module-scope helper. 

### Practical consequence

* **Uncompressed, unencrypted, non-chunked JSON values** export fine (fast path via `DEFAULT_CODEC.deserialize(...)`). 
* Values that require `decodeValue(...)` will hit a `ReferenceError` and be skipped by the function’s outer `try/catch` (“skip row on decode error”). 

> Tip
> If you need a reliable export of *all* values (including chunked/compressed/encrypted), build the snapshot by calling `driver.scan()` (because the driver has access to its own decode pipeline). `scan()` yields decoded `{key,value}` rows via `onChunk`. 

---

# **14.7 Cross‑Tab Broadcast: Channel Mismatch Gotcha**

## **14.7.1 `idbPersistence()` can broadcast on a configurable channel (✅ Confirmed)**

The driver will try to create:

```js
new BroadcastChannel(String(cfg.channel))
```

and emits messages like:

* `{ type: "set", key }`
* `{ type: "del", key }`
* `{ type: "clear" }` (or `{ type: "clear", prefix }`)
* `{ type: "sweep", removed }`

Each message includes `{ db: cfg.dbName, t: Date.now(), ... }`. 

## **14.7.2 But `onIDBBroadcast()` always listens on `"rnr-idb"` (✅ Confirmed)**

Even if you configured `opts.channel` to something else, the helper does:

```js
new BroadcastChannel("rnr-idb")
```

and filters by `dbName`. 

### Recommended rule

* If you use the built-in helper `onIDBBroadcast(dbName, handler)`, keep `idbPersistence({ channel: "rnr-idb" })` (default).
* If you change the channel, subscribe manually to your channel.

Manual subscription example:

```js
export function onCustomIDBChannel({ channel, dbName }, handler) {
  const bc = new BroadcastChannel(String(channel));
  const h = (ev) => {
    const msg = ev && ev.data;
    if (msg && msg.db === dbName) handler(msg);
  };
  bc.addEventListener("message", h);
  return () => {
    bc.removeEventListener("message", h);
    bc.close();
  };
}
```

---

# **14.8 Summary Checklist**

If you’re maintaining a production app:

* ✅ Prefer `idbPersistence()` for anything beyond a single snapshot.
* ✅ Migrate legacy stores using `listIDBKeys()` + `createIDBDriver().load()` + `idbPersistence().set()`.
* ✅ Decide early if you need a custom `codec` (JSON vs domain-specific formats).
* ✅ Schedule:

  * `sweepExpired(dbName)` regularly (TTL cleanup)
  * `compactIDB(dbName)` occasionally (orphan chunk + stale tag cleanup)
* ✅ If you customize `channel`, don’t rely on `onIDBBroadcast()`.

---

## **Reply: “Begin Chapter 15” to continue.**

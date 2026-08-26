# **RawNode Reactive Storage — `resources/assets/js/reactive/libs/storage.js` Documentation**

## **CHAPTER 6 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter is the “control room” for **RawNode Reactive Storage**.

You’ll learn how to configure:

* The **global scheduler** used for cooperative time-slicing
* The **legacy** `createIDBDriver()` (back-compat) configuration
* The modern **feature driver** `idbPersistence()` via `IDBOptions`
* The **payload pipeline** (codec → compression → encryption → checksum → chunking)
* Cross-tab **BroadcastChannel** behavior, and what can (and can’t) be customized

Everything here is derived directly from the module’s implementation. 

---

## **6.1 Configuration Map**

There are **two layers** of configuration in this module:

### **A) Module-global configuration**

* `configureIDBScheduler(policy)` updates the module’s internal scheduling defaults used by:

  * time-sliced loops like `_sliceLoop()`
  * `requestIdleCallback()` timeout selection (when mode is `"idle"`) 

### **B) Per-driver configuration**

* `createIDBDriver({ dbName, storeName })` configures the *legacy* minimal driver. 
* `idbPersistence(opts)` configures the feature-complete driver via `IDBOptions` (recommended for new code). 

> Tip
> Set the global scheduler **once at app startup**, then create drivers. New drivers inherit the current scheduler defaults (unless you override `opts.scheduler`). 

---

## **6.2 Global Scheduler Configuration**

### **✅ Confirmed: `configureIDBScheduler(policy)` is module-global**

The module maintains a private scheduler state:

* `__SCHED.mode` (default `"microtask"`)
* `__SCHED.sliceMs` (default `7`) 

### **Signature**

```js
configureIDBScheduler(policy?: { mode?: "microtask"|"raf"|"idle", sliceMs?: number }): void
```

### **Policy Options**

| Option    | Type                             |       Default | Meaning                              | Notes                                                                                                                                      |
| --------- | -------------------------------- | ------------: | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `mode`    | `"microtask" \| "raf" \| "idle"` | `"microtask"` | How the module yields between slices | `"raf"` requires `requestAnimationFrame`; `"idle"` requires `requestIdleCallback`; both fall back to a resolved Promise when unavailable.  |
| `sliceMs` | `number`                         |           `7` | Time budget per slice                | Must be `> 0`. Floored via `sliceMs \| 0`.                                                                                                 |

### **How yielding really works**

* `"raf"` → yields via `requestAnimationFrame` **only if available** 
* `"idle"` → yields via `requestIdleCallback` **only if available**, with a timeout derived from `__SCHED.sliceMs` clamped to **4–50ms** 
* otherwise → yields via `Promise.resolve()` 

> Note
> Even if a driver uses a per-driver `opts.scheduler.sliceMs`, the `"idle"` yield timeout is still based on the **module-global** `__SCHED.sliceMs` (not the per-driver value). That’s because `_yieldOnce()` reads `__SCHED.sliceMs` directly. 

### **Example: smoother UI under heavy batch ops**

```js
import { configureIDBScheduler, idbPersistence } from "./storage.js";

// Align storage operations with the render loop:
configureIDBScheduler({ mode: "raf", sliceMs: 6 });

const cache = idbPersistence({
  dbName: "app-cache",
  scheduler: { mode: "raf", sliceMs: 6 },
});
```

### **Example: “background-friendly” mode**

```js
import { configureIDBScheduler } from "./storage.js";

// Yield to idle time when available
configureIDBScheduler({ mode: "idle", sliceMs: 12 });
```

> Warning
> `"microtask"` yields do **not** guarantee a paint between slices (microtasks run before rendering). If you’re doing long, continuous operations and need consistent UI responsiveness, prefer `"raf"` or `"idle"` when available. 

---

## **6.3 Legacy Driver Configuration: `createIDBDriver()`**

`createIDBDriver()` exists strictly for **backward compatibility**. It’s a tiny wrapper that stores and loads values from one object store, keyed by your `key`. 

### **Legacy Config Options**

| Option      | Type     |         Default | Meaning                 | Notes                                                          |
| ----------- | -------- | --------------: | ----------------------- | -------------------------------------------------------------- |
| `dbName`    | `string` |   `"rnr-cache"` | IndexedDB database name | Version is always `1` for legacy driver.                       |
| `storeName` | `string` | `"reactiveMap"` | Object store name       | Store uses the “out-of-line key” pattern (`put(value, key)`).  |

### **SSR / no-IDB fallback**

✅ Confirmed: if `indexedDB` is unavailable, legacy driver logs **once** and returns an in-memory `Map`-backed stub. 

> Tip
> For any new cache/resource persistence work, use `idbPersistence()` instead. The feature driver supports TTL, tags, chunking, optional compression/encryption, scans, and maintenance helpers.

---

## **6.4 `idbPersistence()` Options Overview**

`idbPersistence(opts)` is the module’s modern persistence driver and the main configuration surface. 

### **Top-level `IDBOptions`**

| Option        | Type                                                  |                                                               Default | Meaning                | Notes                                                                                                    |
| ------------- | ----------------------------------------------------- | --------------------------------------------------------------------: | ---------------------- | -------------------------------------------------------------------------------------------------------- |
| `dbName`      | `string`                                              |                                            `"rawnode-reactive-cache"` | DB name                | One live connection per driver instance; DB closes on `versionchange`.                                   |
| `version`     | `number`                                              |                                                                   `1` | Schema version         | Bump to trigger `onupgradeneeded`.                                                                       |
| `store`       | `string`                                              |                                                                `"kv"` | Primary KV store       | Created with `keyPath: "key"`.                                                                           |
| `extraStores` | `string[]`                                            |                                                                  `[]` | Extra stores to create | Created if missing, but not included in default `withTxn()` store list (see pitfalls).                   |
| `upgrade`     | `(db, oldV, newV) => void`                            |                                                           `undefined` | User migration hook    | Called inside `onupgradeneeded` after internal store/index setup. Errors go to `onError`.                |
| `indexes`     | `{ ttlIndex?: boolean, tagIndex?: boolean }`          |                                    `{ ttlIndex:true, tagIndex:true }` | Create indexes         | TTL creates `by_expiresAt` on the primary store. Tag index creates `by_tag` indexes on `meta` + `tags`.  |
| `payload`     | `{ maxChunkBytes?, useCompression?, useEncryption? }` | `{ maxChunkBytes: 512KB, useCompression:false, useEncryption:false }` | Payload strategy       | Controls chunking + optional gzip + optional AES-GCM.                                                    |
| `codec`       | `{ serialize?, deserialize? }`                        |                                                            JSON codec | Value encoding         | Default is `JSON.stringify/parse`.                                                                       |
| `crypto`      | `{ deriveKey?, key?, ivBytes? }`                      |                                            `{ key:null, ivBytes:12 }` | AES-GCM config         | `ivBytes` clamped to 12–16. `deriveKey` is called with an **empty string**.                              |
| `scheduler`   | `{ mode?, sliceMs? }`                                 |                                                       module defaults | Per-driver scheduler   | Defaults to whatever `__SCHED` is at creation time.                                                      |
| `channel`     | `string`                                              |                                                           `"rnr-idb"` | BroadcastChannel name  | Best-effort, can be disabled with falsy.                                                                 |
| `onError`     | `(e:any)=>void`                                       |                                                  console.warn wrapper | Error sink             | Used across migration, decoding, transaction errors, etc.                                                |

---

## **6.5 Schema & Migration Strategy**

### **✅ Confirmed: stores created by the driver**

During `onupgradeneeded`, the driver ensures these stores exist:

* `cfg.store` (default `"kv"`) with `{ keyPath: "key" }`
* `"meta"` with `{ keyPath: "key" }`
* `"chunks"` with `{ keyPath: "ck" }`
* `"tags"` with `{ keyPath: "tk" }`
* any `extraStores[]` are created if missing (no keyPath specified) 

### **What to bump `version` for**

✅ Confirmed: `indexedDB.open(cfg.dbName, cfg.version)` is used, so **any increase** triggers `onupgradeneeded`. 

Bump `version` when you:

* add or rename object stores
* add indexes (internal or custom)
* change your own schema inside `upgrade()`

### **Example: additive upgrade hook**

```js
import { idbPersistence } from "./storage.js";

const cache = idbPersistence({
  dbName: "app-cache",
  version: 2,
  upgrade(db, oldV, newV) {
    if (oldV < 2) {
      // Additive store creation
      if (!db.objectStoreNames.contains("http-cache")) {
        db.createObjectStore("http-cache");
      }
    }
  },
});
```

> Warning
> The internal stores (`meta`, `chunks`, `tags`) are part of the driver’s feature set. If you manipulate them directly, do so carefully and consistently—otherwise you can create orphaned metadata that requires compaction to clean up.

---

## **6.6 Index Configuration: TTL + Tags**

### **6.6.1 TTL index (`indexes.ttlIndex`)**

When enabled, the driver creates:

* `kv.index("by_expiresAt")` on the `expiresAt` field (non-unique). 

**Where it’s used:**

* `sweep(now)` prefers the TTL index when present. 
* `scan({ index: "ttl" })` tries to use the TTL index. 
* `sweepExpired()` (maintenance helper) similarly prefers the TTL index. 

> Note
> TTL eviction in this module is **soft** by design:
>
> * `get()` returns `null` if expired and schedules a background delete of the KV record. 
> * `sweep()` deletes expired KV records cooperatively. 
>   If you need aggressive reclaiming of orphaned chunks, use compaction helpers (covered in later chapters).

### **6.6.2 Tag indexes (`indexes.tagIndex`)**

When enabled, the driver creates:

* `meta.index("by_tag")` (multiEntry on `tags[]`)
* `tags.index("by_tag")` (non-unique on `tag`) 

**Where it’s used:**

* `scan({ index: "tag", range: "<tag>" })` uses the `tags` store index to iterate keys by tag. 
* `del(key)` attempts to remove tag rows by first reading the key’s `meta.tags`. 
* `set(key, ..., { tags })` writes:

  * one `meta` row with `tags: string[]`
  * many `tags` rows with compound keys `"<tag>::<key>"` 

### **Example: tagging cached resources**

```js
import { idbPersistence } from "./storage.js";

const cache = idbPersistence({ dbName: "app-cache" });

await cache.set("user:42", { id: 42, name: "Ada" }, {
  ttl: 60_000,
  tags: ["user", "entity:user"],
});

await cache.set("user:43", { id: 43, name: "Linus" }, {
  ttl: 60_000,
  tags: ["user", "entity:user"],
});
```

---

## **6.7 Payload Configuration Deep Dive**

This module’s payload pipeline is:

```
value
  → codec.serialize(value)              (string)
  → UTF-8 bytes                         (Uint8Array)
  → [optional gzip compression]          (bytes)
  → [optional AES-GCM encryption]        (bytes)
  → adler32 checksum                     (uint32)
  → [optional chunking into "chunks"]    (ArrayBuffer parts)
  → stored record in "kv"
```

✅ Confirmed: checksum is computed after compression/encryption, and verified on decode (throws `"checksum_mismatch"`). 

---

### **6.7.1 `payload.maxChunkBytes`**

| Option                  | Type     |      Default | Meaning                                  | Notes                                        |
| ----------------------- | -------- | -----------: | ---------------------------------------- | -------------------------------------------- |
| `payload.maxChunkBytes` | `number` | `512 * 1024` | Max encoded payload size before chunking | If `<= 0`, chunking is effectively disabled. |

✅ Confirmed: chunking happens when:

* `maxChunkBytes > 0`
* `encodedBytes.length > maxChunkBytes` 

**Chunk storage layout**

* KV record contains `rec.chunks: string[]`
* Chunk store `chunks` contains `{ ck, data }` with `ck` as keyPath. 

> Warning
> Chunk insert errors do **not** fail the entire operation immediately. Each chunk `put()` resolves “best-effort” (error still advances the loop). A missing chunk on read becomes an empty buffer and may cause decode failure (often checksum mismatch), which results in `get()` returning `null` and reporting to `onError`.

---

### **6.7.2 `payload.useCompression` + per-write `meta.compress`**

| Option                   | Type      | Default | Meaning                              | Notes                                                  |
| ------------------------ | --------- | ------: | ------------------------------------ | ------------------------------------------------------ |
| `payload.useCompression` | `boolean` | `false` | Enables compression support          | Requires `CompressionStream` + `DecompressionStream`.  |
| `meta.compress`          | `boolean` | `false` | Request compression for *this write* | Compression only occurs if **both** are true.          |

✅ Confirmed:

* Uses gzip via `new CompressionStream("gzip")`
* Only attempts compression for payloads larger than 64 bytes
* Compression failures are silently ignored and stored as uncompressed. 

**Example**

```js
import { idbPersistence } from "./storage.js";

const cache = idbPersistence({
  dbName: "app-cache",
  payload: {
    maxChunkBytes: 512 * 1024,
    useCompression: true,
    useEncryption: false,
  },
});

await cache.set("big:list", Array.from({ length: 10_000 }, (_, i) => i), {
  compress: true,  // per-write request
  ttl: 10 * 60_000,
});
```

---

### **6.7.3 `payload.useEncryption` + `crypto`**

| Option                  | Type                                      |     Default | Meaning                | Notes                                         |
| ----------------------- | ----------------------------------------- | ----------: | ---------------------- | --------------------------------------------- |
| `payload.useEncryption` | `boolean`                                 |     `false` | Encrypt values at rest | AES-GCM via WebCrypto.                        |
| `crypto.key`            | `CryptoKey \| null`                       |      `null` | AES-GCM key            | Must support `"encrypt"` + `"decrypt"`.       |
| `crypto.deriveKey`      | `(passphrase:string)=>Promise<CryptoKey>` | `undefined` | Key derivation hook    | **Called with `""`** in this implementation.  |
| `crypto.ivBytes`        | `number`                                  |        `12` | IV size                | Clamped to 12–16.                             |

✅ Confirmed:

* Uses `AES-GCM`
* Generates a random IV per write
* Stores encryption metadata in the record as `{ alg:"AES-GCM", iv:"<base64>" }` 

> Warning
> The driver does **not** accept a passphrase at `set()` time. If you provide `crypto.deriveKey`, it will be invoked with an **empty string**, so your derivation function must not rely on the argument (capture secrets in a closure or provide `crypto.key` directly). 

**Example: generate a key and enable encryption**

```js
import { idbPersistence } from "./storage.js";

const key = await crypto.subtle.generateKey(
  { name: "AES-GCM", length: 256 },
  true,
  ["encrypt", "decrypt"]
);

const cache = idbPersistence({
  dbName: "secure-cache",
  payload: {
    maxChunkBytes: 512 * 1024,
    useCompression: false,
    useEncryption: true,
  },
  crypto: { key, ivBytes: 12 },
});

await cache.set("session", { token: "abc123" }, { ttl: 15 * 60_000 });
const session = await cache.get("session");
console.log(session);
```

---

### **6.7.4 Codec customization (`codec.serialize` / `codec.deserialize`)**

✅ Confirmed: the driver always serializes values to string via `codec.serialize`, and parses via `codec.deserialize`. Default is JSON.

| Option              | Type                  |          Default | Meaning                       | Notes                                 |
| ------------------- | --------------------- | ---------------: | ----------------------------- | ------------------------------------- |
| `codec.serialize`   | `(value:any)=>string` | `JSON.stringify` | Converts value to a string    | Must be deterministic for your data.  |
| `codec.deserialize` | `(text:string)=>any`  |     `JSON.parse` | Parses a string back to value | Should throw on invalid payloads.     |

**Example: store raw strings without JSON encoding**

```js
import { idbPersistence } from "./storage.js";

const cache = idbPersistence({
  dbName: "text-cache",
  codec: {
    serialize: (v) => String(v),
    deserialize: (s) => String(s),
  },
});

await cache.set("greeting", "hello");
console.log(await cache.get("greeting")); // "hello"
```

> Warning
> `idbPersistence()` options are merged with a **shallow** `Object.assign(...)`. If you pass a nested object like `payload: { useCompression: true }`, you replace the entire default payload object (including `maxChunkBytes`). Prefer manual deep-merge (see presets). 

---

## **6.8 Per-driver Scheduler (`opts.scheduler`)**

Each `idbPersistence()` instance builds a driver-local policy:

* `POLICY.mode` = `cfg.scheduler.mode || __SCHED.mode`
* `POLICY.sliceMs` = `cfg.scheduler.sliceMs || __SCHED.sliceMs` (with integer coercion)

This `POLICY` is used for:

* chunk writes (`set()` chunk loop)
* tag row writes
* `mget()` slicing
* parts of `scan()` flushing behavior

**Example: idle-yield scans**

```js
import { idbPersistence } from "./storage.js";

const cache = idbPersistence({
  dbName: "app-cache",
  scheduler: { mode: "idle", sliceMs: 10 },
});

// Stream results out without blocking too long
await cache.scan({
  prefix: "user:",
  onChunk(rows) {
    for (const { key, value } of rows) console.log(key, value);
  },
});
```

---

## **6.9 Broadcast Channel Configuration**

### **✅ Confirmed: driver broadcasts are best-effort**

If `BroadcastChannel` exists and `cfg.channel` is truthy, the driver opens a channel and publishes messages after certain operations.

Examples of emitted events:

* after `set()` → `{ type:"set", key }`
* after `del()` → `{ type:"del", key }`
* after `clear()` → `{ type:"clear" }` or `{ type:"clear", prefix }`
* after `sweep()` when removed > 0 → `{ type:"sweep", removed }`

Messages also include `{ db: cfg.dbName, t: Date.now() }`. 

### **Disabling broadcasts**

Set `channel` to a falsy value:

```js
import { idbPersistence } from "./storage.js";

const cache = idbPersistence({
  dbName: "app-cache",
  channel: "", // disables BroadcastChannel usage (best-effort)
});
```

### **Important compatibility note**

✅ Confirmed: `onIDBBroadcast(dbName, handler)` always listens on the hard-coded channel `"rnr-idb"`. It does **not** read your per-driver `channel` option. 

> Tip
> If you customize `opts.channel`, you must also subscribe manually with your own `BroadcastChannel(opts.channel)`.

---

## **6.10 Error Handling (`opts.onError`)**

### **✅ Confirmed: `onError` is the central error sink**

The driver calls `cfg.onError(e)` in multiple places, including:

* upgrade hook failures (`cfg.upgrade(...)` wrapped with try/catch)
* decode failures during `get()` (returns `null` after reporting)
* transaction failures on `del()` and `set()` catch paths
* quota recovery attempts (compaction + retry path)

**Example: structured logging**

```js
import { idbPersistence } from "./storage.js";

const cache = idbPersistence({
  dbName: "app-cache",
  onError(e) {
    console.warn("[cache]", e?.name || "Error", e?.message || e);
  },
});
```

> Warning
> Some failures are intentionally “soft”: for example, `get()` will swallow decode errors, call `onError`, and return `null`. If you need to distinguish “missing key” vs “decode failure”, you’ll need additional instrumentation (see later debugging chapter). 

---

## **6.11 Recommended Presets**

These presets are **just plain objects** you can paste into your app. They strictly use real `IDBOptions` keys.

### **Preset A — “UI Smooth Cache” (render-friendly)**

```js
import { configureIDBScheduler, idbPersistence } from "./storage.js";

configureIDBScheduler({ mode: "raf", sliceMs: 6 });

const cache = idbPersistence({
  dbName: "app-cache",
  scheduler: { mode: "raf", sliceMs: 6 },
  indexes: { ttlIndex: true, tagIndex: true },
  payload: {
    maxChunkBytes: 512 * 1024,
    useCompression: false,
    useEncryption: false,
  },
});
```

### **Preset B — “Compressed Payloads”**

```js
import { idbPersistence } from "./storage.js";

const cache = idbPersistence({
  dbName: "app-cache",
  payload: {
    maxChunkBytes: 512 * 1024,
    useCompression: true,
    useEncryption: false,
  },
});

// Enable compression per write
await cache.set("big", { /* ... */ }, { compress: true });
```

### **Preset C — “Encrypted Cache at Rest”**

```js
import { idbPersistence } from "./storage.js";

const key = await crypto.subtle.generateKey(
  { name: "AES-GCM", length: 256 },
  true,
  ["encrypt", "decrypt"]
);

const cache = idbPersistence({
  dbName: "secure-cache",
  payload: {
    maxChunkBytes: 512 * 1024,
    useCompression: false,
    useEncryption: true,
  },
  crypto: { key, ivBytes: 12 },
});
```

### **Preset D — “Safe Deep Merge Pattern” (avoid shallow-merge footguns)**

✅ Confirmed: options merge is shallow. 
So do this:

```js
import { idbPersistence } from "./storage.js";

const DEFAULTS = {
  indexes: { ttlIndex: true, tagIndex: true },
  payload: { maxChunkBytes: 512 * 1024, useCompression: false, useEncryption: false },
  crypto: { key: null, ivBytes: 12 },
  scheduler: { mode: "microtask", sliceMs: 7 },
};

const cache = idbPersistence({
  dbName: "app-cache",

  // Deep-merge nested objects manually
  indexes: { ...DEFAULTS.indexes, tagIndex: true },
  payload: { ...DEFAULTS.payload, useCompression: true },
  scheduler: { ...DEFAULTS.scheduler, mode: "raf" },
});
```

---

## **6.12 Configuration Pitfalls Checklist**

These are the “paper cuts” you’ll avoid by knowing how the module behaves internally.

### ✅ Confirmed pitfalls from the implementation

* **Shallow merge of nested objects**
  Passing `payload`, `indexes`, `crypto`, or `scheduler` replaces the defaults; it does not deep-merge. 

* **`crypto.deriveKey()` receives an empty string**
  The driver calls `deriveKey("")` (no user passphrase flow exists). 

* **`onIDBBroadcast()` always uses `"rnr-idb"`**
  Custom `opts.channel` won’t be observed by `onIDBBroadcast`. 

* **`extraStores` are created, but not included in driver’s `withTxn()` store list**
  The exported `withTxn` wrapper only includes `[cfg.store, "meta", "tags", "chunks"]`. If you need extra stores, you must open your own IDB transaction.

* **`listIDBKeys(..., { budgetMs })` passes a budget but `_scanStore()` ignores it**
  The helper forwards `{ budgetMs }`, but `_scanStore()` does not use `opts` at all.

* **`exportIDBSnapshot()` references `decodeValue(...)`**
  In the file, `exportIDBSnapshot()` attempts `decodeValue(buf, rec)` on fallback. However, `decodeValue` is defined inside `idbPersistence()` (not in module scope). This implies that path may throw `ReferenceError: decodeValue is not defined` when hit. 
  *Practical workaround:* export by iterating keys and using the driver API:

  ```js
  import { idbPersistence, listIDBKeys } from "./storage.js";

  const driver = idbPersistence({ dbName: "app-cache" });
  const keys = await listIDBKeys("app-cache", { prefix: "" });
  const values = await driver.mget(keys);

  const snapshot = JSON.stringify(
    keys.map((k, i) => ({ key: k, value: values[i] }))
  );
  ```

> Note
> Some of these are likely intentional “best-effort” design decisions (especially around broadcasting and soft decode failures), but the snapshot decode symbol issue is a concrete code-level mismatch and worth testing in your target runtime. 

---

## **6.13 Chapter Summary**

In this chapter you configured the module with confidence:

* Global scheduling (`configureIDBScheduler`) controls cooperative slicing behavior. 
* `idbPersistence()` is highly configurable, but nested configs are **shallow-merged** (manual deep merge recommended). 
* Tags + TTL are implemented via supporting stores and optional indexes.
* Compression and encryption are optional and best-effort, with checksum validation guarding decode integrity. 
* Broadcast behavior is powerful, but **channel naming must be aligned** if you customize it. 

---

Reply: **“Begin Chapter 7”** to continue.

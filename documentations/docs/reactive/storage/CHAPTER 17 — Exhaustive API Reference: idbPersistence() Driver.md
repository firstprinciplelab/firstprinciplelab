# **RawNode Reactive — `resources/assets/js/reactive/libs/storage.js` Documentation**

## **CHAPTER 17 — Exhaustive API Reference: `idbPersistence()` Driver**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **17.1 Chapter Purpose**

This chapter documents the **modern persistence driver** returned by:

```js
idbPersistence(opts?)
```

This is the main production API for RawNode Reactive Storage.

Unlike the legacy `createIDBDriver()` API, `idbPersistence()` returns a feature-rich driver with:

* Single-key reads/writes
* Bulk reads/writes
* Prefix clearing
* TTL expiration
* Tag metadata
* Scanning
* Expired-record sweeping
* Transaction access
* Connection cleanup
* IndexedDB availability detection
* SSR / no-IDB memory fallback

This chapter focuses only on the **returned driver object**.

---

# **17.2 Driver Surface Overview**

## **17.2.1 Returned API**

```js
const driver = idbPersistence(opts);
```

Returns:

```js
{
  get,
  set,
  has,
  del,
  clear,
  mget,
  mset,
  scan,
  sweep,
  close,
  available,
  withTxn,
}
```

---

## **17.2.2 API table**

| Method                   | Type           | Purpose                                                | Stable?     |
| ------------------------ | -------------- | ------------------------------------------------------ | ----------- |
| `get(key)`               | async function | Read and decode one value                              | ✅ Confirmed |
| `set(key, value, meta?)` | async function | Encode and persist one value                           | ✅ Confirmed |
| `has(key)`               | async function | Check if a key exists                                  | ✅ Confirmed |
| `del(key)`               | async function | Delete one key and best-effort metadata                | ✅ Confirmed |
| `clear(prefix?)`         | async function | Clear all data or keys matching prefix                 | ✅ Confirmed |
| `mget(keys)`             | async function | Read multiple keys cooperatively                       | ✅ Confirmed |
| `mset(entries)`          | async function | Write multiple entries cooperatively                   | ✅ Confirmed |
| `scan(opts?)`            | async function | Stream decoded rows by prefix, TTL index, or tag index | ✅ Confirmed |
| `sweep(now?)`            | async function | Remove expired rows from main store                    | ✅ Confirmed |
| `close()`                | async function | Close the underlying DB connection                     | ✅ Confirmed |
| `available()`            | function       | Return whether IndexedDB exists                        | ✅ Confirmed |
| `withTxn(fn, mode?)`     | async function | Run custom work inside a transaction over core stores  | ✅ Confirmed |

---

# **17.3 Driver Creation**

## **17.3.1 Signature**

```js
idbPersistence(opts?: IDBOptions): IDBDriver
```

## **17.3.2 Minimal usage**

```js
import { idbPersistence } from "./storage.js";

const cache = idbPersistence();

await cache.set("hello", { message: "world" });

console.log(await cache.get("hello"));
// { message: "world" }
```

## **17.3.3 Recommended production usage**

```js
import { idbPersistence } from "./storage.js";

const cache = idbPersistence({
  dbName: "rawnode-reactive-cache",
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
  onError(error) {
    console.warn("[storage]", error?.name, error?.message);
  },
});
```

---

# **17.4 Method: `get(key)`**

## **17.4.1 Purpose**

Reads a single persisted value by key.

`get()` performs the full read pipeline:

1. Open the database if needed.
2. Read the record from the primary store.
3. Return `null` if missing.
4. Return `null` if expired and schedule best-effort deletion.
5. Reassemble chunks if needed.
6. Decrypt if metadata says encrypted.
7. Decompress if metadata says compressed.
8. Verify checksum if present.
9. Deserialize via the configured codec.
10. Return decoded value.

---

## **17.4.2 Signature**

```js
get(key: string): Promise<any | null>
```

---

## **17.4.3 Parameters**

| Parameter | Type     | Required | Meaning                            |
| --------- | -------- | -------: | ---------------------------------- |
| `key`     | `string` |    ✅ Yes | Key to read from the primary store |

---

## **17.4.4 Return value**

```js
Promise<any | null>
```

Returns:

* decoded value when found and valid
* `null` when:

  * key is missing
  * record is expired
  * value cannot be decoded
  * checksum validation fails
  * required chunks are missing/corrupt
  * decryption/decompression fails in a way that prevents decode

---

## **17.4.5 Side effects**

`get()` can have side effects:

* If a record is expired, it returns `null` and schedules a best-effort delete of the primary record.
* If decoding fails, it calls `cfg.onError(e)` and returns `null`.

> Note
> `get()` is intentionally cache-friendly. A bad record behaves like a cache miss instead of crashing the app.

---

## **17.4.6 Throws / errors**

In normal decode-error paths, `get()` catches errors and resolves `null`.

However, it can still reject if:

* opening IndexedDB fails
* the initial read transaction fails before the internal decode catch is reached

Use `try/catch` for production code that cannot tolerate rejected reads.

```js
try {
  const value = await cache.get("profile:me");
  if (value == null) {
    // cache miss / expired / undecodable
  }
} catch (error) {
  console.warn("IndexedDB read failed:", error);
}
```

---

## **17.4.7 Runtime environment**

| Environment             | Behavior                                                |
| ----------------------- | ------------------------------------------------------- |
| Browser with IndexedDB  | Reads from IndexedDB                                    |
| No IndexedDB / SSR      | Reads from memory fallback                              |
| Compression unavailable | Compressed records may fail to decode and return `null` |
| Crypto unavailable      | Encrypted records may fail to decode and return `null`  |

---

## **17.4.8 Examples**

### **Example A — simple read**

```js
const user = await cache.get("user:42");

if (user) {
  console.log("Hello", user.name);
} else {
  console.log("Cache miss");
}
```

### **Example B — read with fallback fetch**

```js
async function getCachedUser(id) {
  const key = `user:${id}`;

  const hit = await cache.get(key);
  if (hit != null) return hit;

  const fresh = await fetch(`/api/users/${id}`).then(r => r.json());

  await cache.set(key, fresh, {
    ttl: 5 * 60_000,
    tags: ["user", `user:${id}`],
  });

  return fresh;
}
```

---

# **17.5 Method: `set(key, value, meta?)`**

## **17.5.1 Purpose**

Stores a single value.

`set()` performs the full write pipeline:

1. Compute TTL expiration.
2. Serialize with configured codec.
3. Convert to bytes.
4. Optionally compress.
5. Optionally encrypt.
6. Compute checksum.
7. Inline store or chunk payload.
8. Write primary record.
9. Write metadata row.
10. Write tag rows.
11. Emit best-effort broadcast message.
12. On quota errors, compact and retry once.

---

## **17.5.2 Signature**

```js
set(
  key: string,
  value: any,
  meta?: {
    ttl?: number,
    tags?: string[],
    compress?: boolean
  }
): Promise<void>
```

---

## **17.5.3 Parameters**

| Parameter       | Type       | Required | Meaning                            |
| --------------- | ---------- | -------: | ---------------------------------- |
| `key`           | `string`   |    ✅ Yes | Primary key to store               |
| `value`         | `any`      |    ✅ Yes | Value to serialize and persist     |
| `meta`          | `object`   |       No | Optional write metadata            |
| `meta.ttl`      | `number`   |       No | Time-to-live in milliseconds       |
| `meta.tags`     | `string[]` |       No | Tags attached to the key           |
| `meta.compress` | `boolean`  |       No | Request compression for this write |

---

## **17.5.4 Write metadata options**

| Option     | Type       | Default | Meaning                                   | Notes                                                                                 |                             |
| ---------- | ---------- | ------: | ----------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------- |
| `ttl`      | `number`   |     `0` | Milliseconds until expiration             | Coerced with `ttl                                                                     | 0`; use realistic durations |
| `tags`     | `string[]` |    `[]` | Tags to store in `meta` and `tags` stores | Falsy values are removed; tags are converted to strings                               |                             |
| `compress` | `boolean`  | `false` | Request gzip compression                  | Only works if driver compression is enabled and platform supports compression streams |                             |

---

## **17.5.5 Return value**

```js
Promise<void>
```

`set()` does not return the stored value.

---

## **17.5.6 Side effects**

`set()` may:

* create or open the IndexedDB database
* create schema stores during upgrade
* write into:

  * primary store (`cfg.store`)
  * `"meta"`
  * `"tags"`
  * `"chunks"`
* emit a BroadcastChannel message:

  * `{ type: "set", key }`
* run progressive compaction if a quota-like error occurs
* retry the write once after compaction

---

## **17.5.7 Throws / errors**

`set()` is intentionally **best-effort**.

Errors may be:

* caught and passed to `cfg.onError`
* swallowed after best-effort recovery
* retried once for quota-like failures

This means you should not treat `await set(...)` as a strict proof that data is durable.

> Warning
> If your app requires strict “write must persist or throw” semantics, this driver is not a source-of-truth database. Use it as a cache.

---

## **17.5.8 Runtime environment**

| Environment                      | Behavior                             |
| -------------------------------- | ------------------------------------ |
| Browser with IndexedDB           | Writes to IndexedDB                  |
| No IndexedDB / SSR               | Writes to memory fallback            |
| Compression unsupported          | Stores uncompressed                  |
| Encryption unsupported or failed | May store unencrypted                |
| Quota pressure                   | Attempts compaction and retries once |

---

## **17.5.9 Examples**

### **Example A — basic write**

```js
await cache.set("settings:theme", "dark");

console.log(await cache.get("settings:theme"));
// "dark"
```

### **Example B — write with TTL and tags**

```js
await cache.set("api:GET:/api/me", { id: 1, name: "Ada" }, {
  ttl: 5 * 60_000,
  tags: ["api", "user", "session"],
});
```

### **Example C — compressed large payload**

```js
const compressedCache = idbPersistence({
  dbName: "large-cache",
  payload: {
    maxChunkBytes: 256 * 1024,
    useCompression: true,
    useEncryption: false,
  },
});

await compressedCache.set("big:list", {
  items: Array.from({ length: 10_000 }, (_, i) => ({ id: i })),
}, {
  compress: true,
  ttl: 10 * 60_000,
});
```

---

# **17.6 Method: `has(key)`**

## **17.6.1 Purpose**

Checks whether the primary store contains a key.

---

## **17.6.2 Signature**

```js
has(key: string): Promise<boolean>
```

---

## **17.6.3 Parameters**

| Parameter | Type     | Required | Meaning      |
| --------- | -------- | -------: | ------------ |
| `key`     | `string` |    ✅ Yes | Key to check |

---

## **17.6.4 Return value**

```js
Promise<boolean>
```

Returns `true` if IndexedDB has a key in the primary store.

---

## **17.6.5 Important TTL behavior**

`has()` does **not** evaluate TTL.

An expired record may still return:

```js
await cache.has(key); // true
await cache.get(key); // null
```

Use `get()` when you need TTL-aware existence.

---

## **17.6.6 Side effects**

None in the IndexedDB path.

In the memory fallback, `has()` checks the memory `Map` directly and also does not enforce TTL.

---

## **17.6.7 Throws / errors**

May reject if opening IndexedDB or the read transaction fails.

---

## **17.6.8 Examples**

### **Example A — existence check**

```js
if (await cache.has("settings:theme")) {
  console.log("Theme is stored");
}
```

### **Example B — TTL-aware alternative**

```js
const value = await cache.get("settings:theme");

if (value != null) {
  console.log("Exists and is readable:", value);
}
```

---

# **17.7 Method: `del(key)`**

## **17.7.1 Purpose**

Deletes one key from the primary store and performs best-effort metadata cleanup.

---

## **17.7.2 Signature**

```js
del(key: string): Promise<void>
```

---

## **17.7.3 Parameters**

| Parameter | Type     | Required | Meaning       |
| --------- | -------- | -------: | ------------- |
| `key`     | `string` |    ✅ Yes | Key to delete |

---

## **17.7.4 Return value**

```js
Promise<void>
```

---

## **17.7.5 Side effects**

`del()`:

* deletes from the primary store
* reads `"meta"` for tag information
* deletes tag rows for known tags
* deletes the `"meta"` row
* emits broadcast:

  * `{ type: "del", key }`

---

## **17.7.6 Important chunk cleanup behavior**

`del()` does **not** delete chunk rows from `"chunks"`.

If the value was chunked, orphan chunks may remain until compaction.

> Tip
> If you delete or overwrite large chunked values frequently, schedule `compactIDB()` occasionally.

---

## **17.7.7 Throws / errors**

`del()` catches transaction errors and routes them to `cfg.onError(e)`.

It still emits a delete broadcast after the awaited best-effort delete flow.

---

## **17.7.8 Examples**

### **Example A — delete one key**

```js
await cache.del("user:42");

console.log(await cache.get("user:42"));
// null
```

### **Example B — delete all keys under a tag**

```js
const rows = [];

await cache.scan({
  index: "tag",
  range: "user:42",
  onChunk(chunk) {
    rows.push(...chunk);
  },
});

for (const row of rows) {
  await cache.del(row.key);
}
```

---

# **17.8 Method: `clear(prefix?)`**

## **17.8.1 Purpose**

Clears stored records.

There are two modes:

1. **Full clear** — no prefix passed.
2. **Prefix clear** — delete keys matching a string prefix.

---

## **17.8.2 Signature**

```js
clear(prefix?: string): Promise<void>
```

---

## **17.8.3 Parameters**

| Parameter | Type     | Required | Meaning                                                |
| --------- | -------- | -------: | ------------------------------------------------------ |
| `prefix`  | `string` |       No | If provided, only keys matching the prefix are cleared |

---

## **17.8.4 Return value**

```js
Promise<void>
```

---

## **17.8.5 Full clear behavior**

When called without `prefix`:

```js
await cache.clear();
```

The driver clears:

* primary store
* `"meta"`
* `"tags"`
* `"chunks"`

Then emits:

```js
{ type: "clear" }
```

This is the most complete cleanup path.

---

## **17.8.6 Prefix clear behavior**

When called with a prefix:

```js
await cache.clear("api:");
```

The driver:

* opens a key range from `prefix` to `prefix + "\uffff"`
* deletes matching primary-store records
* attempts to delete matching `"meta"` records
* does **not** fully clean tag rows
* does **not** clean chunk rows

Then emits:

```js
{ type: "clear", prefix }
```

---

## **17.8.7 Side effects**

`clear()` mutates persistent storage.

Full clear is destructive across all core stores.

Prefix clear is destructive only for matching primary keys, but may leave orphan metadata/chunks.

---

## **17.8.8 Throws / errors**

Full clear uses `withTxn()` and may reject if a transaction fails.

Prefix clear resolves best-effort even if cursor errors occur.

---

## **17.8.9 Examples**

### **Example A — clear the whole cache**

```js
await cache.clear();
```

### **Example B — clear only API cache**

```js
await cache.clear("api:");
```

### **Example C — prefix clear plus later compaction**

```js
import { compactIDB } from "./storage.js";

await cache.clear("route:");

// Reclaim orphan chunks/tag rows later.
await compactIDB("rawnode-reactive-cache");
```

---

# **17.9 Method: `mget(keys)`**

## **17.9.1 Purpose**

Reads multiple keys cooperatively.

Internally, `mget()` loops through the keys and calls `get()` for each one, using the driver’s scheduler policy to avoid doing all work in one uninterrupted burst.

---

## **17.9.2 Signature**

```js
mget(keys: string[]): Promise<Array<any | null>>
```

---

## **17.9.3 Parameters**

| Parameter | Type       | Required | Meaning                |
| --------- | ---------- | -------: | ---------------------- |
| `keys`    | `string[]` |    ✅ Yes | Keys to read, in order |

---

## **17.9.4 Return value**

```js
Promise<Array<any | null>>
```

Returns an array with the same length and order as `keys`.

Each entry is either:

* decoded value
* `null` for miss / expired / decode failure

---

## **17.9.5 Side effects**

Same as `get()` for each key:

* expired records may be soft-deleted
* decode failures call `onError`

---

## **17.9.6 Throws / errors**

May reject if one of the underlying `get()` operations rejects.

---

## **17.9.7 Examples**

### **Example A — read a small bundle**

```js
const [profile, prefs, feed] = await cache.mget([
  "user:42:profile",
  "user:42:prefs",
  "user:42:feed",
]);

console.log({ profile, prefs, feed });
```

### **Example B — safe bundle fallback**

```js
async function getUserBundle(id) {
  const keys = [
    `user:${id}:profile`,
    `user:${id}:prefs`,
    `user:${id}:feed`,
  ];

  const values = await cache.mget(keys);

  return {
    profile: values[0] ?? null,
    prefs: values[1] ?? {},
    feed: values[2] ?? [],
  };
}
```

---

# **17.10 Method: `mset(entries)`**

## **17.10.1 Purpose**

Writes multiple entries cooperatively.

Internally, `mset()` loops through entries and calls `set()` for each one, yielding between slices according to the driver scheduler.

---

## **17.10.2 Signature**

```js
mset(entries: Array<[string, any, object?]>): Promise<void>
```

---

## **17.10.3 Parameters**

| Parameter       | Type                            | Required | Meaning                       |
| --------------- | ------------------------------- | -------: | ----------------------------- |
| `entries`       | `Array<[string, any, object?]>` |    ✅ Yes | Entries to write              |
| `entries[n][0]` | `string`                        |    ✅ Yes | Key                           |
| `entries[n][1]` | `any`                           |    ✅ Yes | Value                         |
| `entries[n][2]` | `object`                        |       No | Optional metadata for `set()` |

---

## **17.10.4 Return value**

```js
Promise<void>
```

If `entries` is empty or not an array, it returns without writing.

---

## **17.10.5 Atomicity**

`mset()` is **not atomic**.

Each item is written via its own `set()` call.

That means:

* earlier entries may be written even if later entries fail
* each write may emit its own broadcast
* each write may independently trigger quota compaction/retry

---

## **17.10.6 Side effects**

Same as repeated `set()` calls.

---

## **17.10.7 Throws / errors**

Because `set()` is fail-soft, many write errors are routed to `onError`.

`mset()` can still reject if an awaited `set()` rejects unexpectedly.

---

## **17.10.8 Examples**

### **Example A — seed defaults**

```js
await cache.mset([
  ["settings:theme", "dark"],
  ["settings:locale", "en"],
  ["settings:sidebar", { collapsed: false }],
]);
```

### **Example B — prefetch route data**

```js
async function prefetchDashboard() {
  const [stats, notifications, profile] = await Promise.all([
    fetch("/api/dashboard/stats").then(r => r.json()),
    fetch("/api/notifications").then(r => r.json()),
    fetch("/api/me").then(r => r.json()),
  ]);

  await cache.mset([
    ["api:GET:/api/dashboard/stats", stats, { ttl: 60_000, tags: ["dashboard"] }],
    ["api:GET:/api/notifications", notifications, { ttl: 30_000, tags: ["dashboard"] }],
    ["api:GET:/api/me", profile, { ttl: 5 * 60_000, tags: ["user"] }],
  ]);
}
```

---

# **17.11 Method: `scan(opts?)`**

## **17.11.1 Purpose**

Streams decoded rows through `onChunk(rows)`.

`scan()` is designed for large stores where returning one giant array would be expensive or UI-blocking.

---

## **17.11.2 Signature**

```js
scan(opts?: {
  prefix?: string,
  index?: "ttl" | "tag",
  range?: any,
  limit?: number,
  reverse?: boolean,
  onChunk?: (rows: Array<{ key: string, value: any }>) => void
}): Promise<void>
```

---

## **17.11.3 Options**

| Option    | Type             |     Default | Meaning                              | Notes                                                                       |
| --------- | ---------------- | ----------: | ------------------------------------ | --------------------------------------------------------------------------- |
| `prefix`  | `string`         | `undefined` | Prefix filter for primary-store scan | Uses `IDBKeyRange.bound(prefix, prefix + "\uffff")`                         |
| `index`   | `"ttl" \| "tag"` | `undefined` | Which index strategy to use          | `"ttl"` uses `by_expiresAt`; `"tag"` uses `tags.by_tag`                     |
| `range`   | `any`            | `undefined` | Tag value for tag scan               | For `index:"tag"`, becomes `IDBKeyRange.only(String(range))`                |
| `limit`   | `number`         | `undefined` | Stop after this many cursor rows     | Count increments per cursor item, not necessarily per emitted decoded value |
| `reverse` | `boolean`        |     `false` | Cursor direction                     | Uses `"prev"` when true                                                     |
| `onChunk` | function         | `undefined` | Receives decoded rows                | Rows are `{ key, value }`                                                   |

---

## **17.11.4 Return value**

```js
Promise<void>
```

`scan()` does not return rows directly.

You receive rows via `onChunk`.

---

## **17.11.5 Scan modes**

### **A) Default primary-store scan**

```js
await cache.scan({
  onChunk(rows) {
    console.log(rows);
  },
});
```

Scans the primary store.

---

### **B) Prefix scan**

```js
await cache.scan({
  prefix: "api:",
  onChunk(rows) {
    console.log("API rows", rows);
  },
});
```

Uses a key range over the primary store.

---

### **C) Tag scan**

```js
await cache.scan({
  index: "tag",
  range: "user:42",
  onChunk(rows) {
    console.log("Tagged rows", rows);
  },
});
```

Uses the `"tags"` store’s `"by_tag"` index.

---

### **D) TTL index scan**

```js
await cache.scan({
  index: "ttl",
  limit: 100,
  onChunk(rows) {
    console.log("TTL-ordered rows", rows);
  },
});
```

Attempts to use the primary store’s `"by_expiresAt"` index.

> Warning
> The `range` option is applied to tag scans. In the current implementation, `range` is not applied to TTL scans.

---

## **17.11.6 Side effects**

`scan()` may:

* decode values
* skip missing/expired/undecodable rows
* soft-delete expired rows from the primary store
* yield between chunks via scheduler policy

---

## **17.11.7 Throws / errors**

Cursor errors generally resolve the scan best-effort.

Decode errors inside row loading may cause a row to be skipped or reported through `onError`, depending on the path.

---

## **17.11.8 Examples**

### **Example A — collect rows into an array**

```js
const rows = [];

await cache.scan({
  prefix: "user:",
  onChunk(chunk) {
    rows.push(...chunk);
  },
});

console.log(rows);
```

### **Example B — render rows incrementally**

```js
const list = document.querySelector("#cache-list");

await cache.scan({
  prefix: "api:",
  limit: 500,
  onChunk(rows) {
    for (const { key, value } of rows) {
      const li = document.createElement("li");
      li.textContent = `${key}: ${JSON.stringify(value)}`;
      list.appendChild(li);
    }
  },
});
```

### **Example C — delete by tag**

```js
async function deleteTagged(tag) {
  const keys = [];

  await cache.scan({
    index: "tag",
    range: tag,
    onChunk(rows) {
      for (const row of rows) {
        keys.push(row.key);
      }
    },
  });

  for (const key of keys) {
    await cache.del(key);
  }
}

await deleteTagged("session");
```

---

# **17.12 Method: `sweep(now?)`**

## **17.12.1 Purpose**

Deletes expired records from the primary store.

This is the driver-level expiration cleanup method.

---

## **17.12.2 Signature**

```js
sweep(now?: number): Promise<number>
```

---

## **17.12.3 Parameters**

| Parameter | Type     |      Default | Meaning                                            |
| --------- | -------- | -----------: | -------------------------------------------------- |
| `now`     | `number` | `Date.now()` | Timestamp used to decide which records are expired |

---

## **17.12.4 Return value**

```js
Promise<number>
```

Returns the number of removed primary-store records.

---

## **17.12.5 Side effects**

`sweep()`:

* deletes expired rows from the primary store
* emits broadcast:

  * `{ type: "sweep", removed }`
  * only when `removed > 0`

---

## **17.12.6 Cleanup scope**

`sweep()` deletes from the primary store only.

It does not guarantee cleanup of:

* `"meta"`
* `"tags"`
* `"chunks"`

Run compaction to clean orphaned auxiliary rows.

---

## **17.12.7 Throws / errors**

Cursor/transaction errors generally resolve best-effort with however many removals occurred before failure.

---

## **17.12.8 Examples**

### **Example A — sweep now**

```js
const removed = await cache.sweep();

console.log("Expired records removed:", removed);
```

### **Example B — test expiration with a fake clock**

```js
const future = Date.now() + 10 * 60_000;

const removed = await cache.sweep(future);

console.log("Would be expired by future timestamp:", removed);
```

---

# **17.13 Method: `close()`**

## **17.13.1 Purpose**

Closes the active IndexedDB connection for this driver instance.

---

## **17.13.2 Signature**

```js
close(): Promise<void>
```

---

## **17.13.3 Parameters**

None.

---

## **17.13.4 Return value**

```js
Promise<void>
```

---

## **17.13.5 Side effects**

* Opens the DB if needed.
* Closes the DB connection.
* Clears the driver’s internal `_db` reference.

---

## **17.13.6 Throws / errors**

Errors during open/close are swallowed.

---

## **17.13.7 Examples**

### **Example A — close during teardown**

```js
await cache.close();
```

### **Example B — close after an isolated maintenance task**

```js
async function runTemporaryCacheTask() {
  const temp = idbPersistence({ dbName: "temp-cache" });

  try {
    await temp.set("task", { done: true });
  } finally {
    await temp.close();
  }
}
```

---

# **17.14 Method: `available()`**

## **17.14.1 Purpose**

Returns whether IndexedDB was detected at module initialization time.

---

## **17.14.2 Signature**

```js
available(): boolean
```

---

## **17.14.3 Parameters**

None.

---

## **17.14.4 Return value**

```js
boolean
```

Returns:

* `true` in the IndexedDB driver path
* `false` in the memory fallback

---

## **17.14.5 Important limitation**

`available()` means IndexedDB exists. It does not prove that:

* opening the DB will succeed
* writes will succeed
* reads will succeed
* storage quota is sufficient

Use a write/read probe when correctness matters.

---

## **17.14.6 Examples**

### **Example A — display persistence mode**

```js
if (cache.available()) {
  console.log("Persistent IndexedDB cache active");
} else {
  console.log("Memory-only cache active");
}
```

### **Example B — robust probe**

```js
async function isActuallyUsable(cache) {
  if (!cache.available()) return false;

  const key = "__probe__";

  try {
    await cache.set(key, { ok: true }, { ttl: 5_000 });
    const value = await cache.get(key);
    await cache.del(key);
    return !!(value && value.ok === true);
  } catch {
    return false;
  }
}
```

---

# **17.15 Method: `withTxn(fn, mode?)`**

## **17.15.1 Purpose**

Runs custom code inside an IndexedDB transaction over the driver’s core stores.

Returned wrapper uses this store list:

```js
[cfg.store, "meta", "tags", "chunks"]
```

This method is useful for advanced inspection, custom reads, or low-level maintenance.

---

## **17.15.2 Signature**

```js
withTxn(
  fn: (tx: IDBTransaction) => Promise<any> | any,
  mode?: "readonly" | "readwrite"
): Promise<any>
```

The implementation resolves when the transaction completes.

---

## **17.15.3 Parameters**

| Parameter | Type                                          |      Default | Meaning                                |
| --------- | --------------------------------------------- | -----------: | -------------------------------------- |
| `fn`      | `(tx: IDBTransaction) => Promise<any> \| any` |     required | Callback that receives the transaction |
| `mode`    | `"readonly" \| "readwrite"`                   | `"readonly"` | Transaction mode                       |

---

## **17.15.4 Return value**

```js
Promise<any>
```

Practical behavior:

* resolves when the transaction completes
* does **not reliably forward** the callback return value

Use outer variables if you need to get data out.

---

## **17.15.5 Side effects**

Depends on your callback.

In `readwrite` mode, you can mutate the primary, meta, tags, and chunks stores.

---

## **17.15.6 Throws / errors**

May reject when:

* opening the database fails
* transaction errors
* callback throws
* callback promise rejects

---

## **17.15.7 Important transaction caution**

IndexedDB transactions can become inactive if you wait too long or cross task boundaries.

Keep custom transaction work simple:

* create requests immediately
* avoid long async gaps
* avoid scheduling `raf` / `idle` inside transaction callbacks

---

## **17.15.8 Examples**

### **Example A — inspect raw record**

```js
let record = null;

await cache.withTxn((tx) => new Promise((resolve) => {
  const req = tx.objectStore("kv").get("user:42");

  req.onsuccess = () => {
    record = req.result || null;
    resolve();
  };

  req.onerror = () => resolve();
}), "readonly");

console.log(record);
```

### **Example B — verify encryption metadata**

```js
async function isEncrypted(cache, key) {
  let record = null;

  await cache.withTxn((tx) => new Promise((resolve) => {
    const req = tx.objectStore("kv").get(key);

    req.onsuccess = () => {
      record = req.result || null;
      resolve();
    };

    req.onerror = () => resolve();
  }), "readonly");

  return !!(record && record.enc && record.enc.alg === "AES-GCM");
}
```

### **Example C — custom metadata read**

```js
let meta = null;

await cache.withTxn((tx) => new Promise((resolve) => {
  const req = tx.objectStore("meta").get("api:GET:/api/me");

  req.onsuccess = () => {
    meta = req.result || null;
    resolve();
  };

  req.onerror = () => resolve();
}), "readonly");

console.log(meta?.tags);
```

---

# **17.16 Memory Fallback Driver Differences**

When IndexedDB is unavailable, `idbPersistence()` returns a memory-backed driver with the same major method names.

## **17.16.1 Supported memory methods**

```js
{
  get,
  set,
  has,
  del,
  clear,
  mget,
  mset,
  scan,
  sweep,
  close,
  available,
  withTxn,
}
```

## **17.16.2 Key differences**

| Feature                 | IndexedDB driver                 | Memory fallback               |
| ----------------------- | -------------------------------- | ----------------------------- |
| Persistence             | Durable browser storage          | In-memory only                |
| `available()`           | `true`                           | `false`                       |
| TTL                     | Stored as `expiresAt` in records | Tracked in `Map`              |
| Tags                    | Stored in `meta` / `tags` stores | Tracked in memory `Map`       |
| Chunking                | Yes                              | No                            |
| Compression             | Yes, optional                    | No                            |
| Encryption              | Yes, optional                    | No                            |
| Broadcast               | Yes, optional                    | No                            |
| `scan({ index:"tag" })` | Supported in IDB path            | Not implemented as index scan |
| `withTxn(fn)`           | Receives `IDBTransaction`        | Calls `fn(null)`              |

---

# **17.17 Common API Mistakes**

## **Mistake 1 — Expecting `set()` to prove durability**

```js
await cache.set("k", "v");
// This does not guarantee durable success in all failure paths.
```

Better:

```js
await cache.set("k", "v");

const confirmed = await cache.get("k");
if (confirmed == null) {
  console.warn("Write did not roundtrip");
}
```

---

## **Mistake 2 — Using `has()` for TTL-aware checks**

```js
if (await cache.has("session")) {
  // May be expired.
}
```

Better:

```js
const session = await cache.get("session");

if (session != null) {
  // readable and not expired
}
```

---

## **Mistake 3 — Expecting `scan()` to return rows**

```js
const rows = await cache.scan({ prefix: "api:" });
// rows is undefined
```

Better:

```js
const rows = [];

await cache.scan({
  prefix: "api:",
  onChunk(chunk) {
    rows.push(...chunk);
  },
});
```

---

## **Mistake 4 — Expecting `mset()` to be atomic**

```js
await cache.mset([
  ["a", 1],
  ["b", 2],
  ["c", 3],
]);
// These are separate set() calls, not one atomic transaction.
```

Better:

```js
// Treat mset as cooperative convenience, not transaction semantics.
```

---

## **Mistake 5 — Custom store name with default maintenance helpers**

```js
const cache = idbPersistence({
  dbName: "app",
  store: "custom",
});

// Later:
await compactIDB("app"); // assumes "kv", not "custom"
```

Better:

```js
// Keep store: "kv" unless you build custom maintenance tooling.
```

---

# **17.18 Chapter Summary**

The `idbPersistence()` driver is the production heart of `storage.js`.

Its strongest features are:

* Simple `get()` / `set()` cache ergonomics
* TTL soft expiration
* Tags for grouped lookup
* Chunking for large values
* Cooperative bulk operations
* Streaming `scan()`
* Best-effort sweeping and broadcast
* SSR-safe memory fallback

Its most important operational rules are:

```txt
Use get() for TTL-aware reads.
Use has() only for raw key existence.
Use set() as best-effort cache persistence.
Use scan() with onChunk().
Use sweep() for expired primary records.
Use compactIDB() for orphan chunks and stale tags.
Use withTxn() carefully and briefly.
Treat memory fallback as non-persistent.
```

---

# **CHAPTER 17 COMPLETE**

Reply: **“Begin Chapter 18”** to continue.

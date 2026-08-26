# **RawNode Reactive — `resources/assets/js/reactive/libs/storage.js` Documentation**

## **CHAPTER 18 — Testing, Verification & Conformance Suite**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **18.1 Chapter Purpose**

This chapter provides a practical **verification suite** for RawNode Reactive Storage.

Use it to confirm that your runtime, configuration, and application assumptions match the real behavior of `storage.js`.

This chapter covers tests for:

* Basic persistence
* TTL behavior
* `has()` vs `get()` behavior
* Tags and tag scans
* Prefix clearing
* Bulk reads/writes
* Chunking
* Compression
* Encryption verification
* Broadcast messages
* Memory fallback awareness
* Maintenance helpers
* Snapshot behavior

> Note
> These examples are written as browser-friendly JavaScript snippets. They do not require a test framework, but you can adapt them to Playwright, Vitest, Jest-with-browser-env, Cypress, or your own RawNode Reactive test harness.

---

# **18.2 Minimal Test Harness**

Use this tiny assertion helper for the examples in this chapter.

```js
export function assert(condition, message = "Assertion failed") {
  if (!condition) {
    throw new Error(message);
  }
}

export function assertEqual(actual, expected, message = "Values are not equal") {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${expected}, got ${actual}`);
  }
}

export function assertDeepEqual(actual, expected, message = "Objects are not equal") {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);

  if (a !== b) {
    throw new Error(`${message}: expected ${b}, got ${a}`);
  }
}

export async function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
```

Recommended test DB naming pattern:

```js
export function testDbName(name) {
  return `rnr-storage-test:${name}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
}
```

> Tip
> Give every test a unique `dbName`. IndexedDB databases persist beyond a single page run unless explicitly deleted, so unique names avoid test cross-contamination.

---

# **18.3 Test 1 — Basic `set()` / `get()` Round Trip**

## **Purpose**

Confirms that the modern driver can persist and retrieve a JSON-compatible value.

## **Code**

```js
import { idbPersistence } from "./storage.js";
import { assertDeepEqual, testDbName } from "./test-utils.js";

export async function testBasicRoundTrip() {
  const cache = idbPersistence({
    dbName: testDbName("basic-round-trip"),
  });

  const value = {
    id: 1,
    name: "Ada",
    roles: ["admin", "editor"],
  };

  await cache.set("user:1", value);

  const loaded = await cache.get("user:1");

  assertDeepEqual(loaded, value, "Stored value should round-trip");

  await cache.close();
}
```

## **Expected behavior**

* `get("user:1")` returns the same JSON-compatible object.
* The result should not be `null`.

## **What this proves**

* IndexedDB opened successfully.
* The default JSON codec works.
* Inline payload storage works.

---

# **18.4 Test 2 — Missing Keys Return `null`**

## **Purpose**

Confirms cache-miss semantics.

## **Code**

```js
import { idbPersistence } from "./storage.js";
import { assertEqual, testDbName } from "./test-utils.js";

export async function testMissingKeyReturnsNull() {
  const cache = idbPersistence({
    dbName: testDbName("missing-key"),
  });

  const value = await cache.get("missing:key");

  assertEqual(value, null, "Missing key should return null");

  await cache.close();
}
```

## **Expected behavior**

```js
await cache.get("missing:key"); // null
```

## **What this proves**

`get()` treats missing records as normal cache misses.

---

# **18.5 Test 3 — TTL Soft Expiration**

## **Purpose**

Confirms that `ttl` causes `get()` to return `null` after expiration.

## **Code**

```js
import { idbPersistence } from "./storage.js";
import { assertEqual, delay, testDbName } from "./test-utils.js";

export async function testTtlSoftExpiration() {
  const cache = idbPersistence({
    dbName: testDbName("ttl"),
  });

  await cache.set("short:lived", { ok: true }, { ttl: 50 });

  const before = await cache.get("short:lived");
  assertEqual(before.ok, true, "Value should exist before TTL expiry");

  await delay(80);

  const after = await cache.get("short:lived");
  assertEqual(after, null, "Expired value should return null");

  await cache.close();
}
```

## **Expected behavior**

* Before TTL expiry: value exists.
* After TTL expiry: `get()` returns `null`.

## **What this proves**

* `ttl` is measured in milliseconds.
* Expiration is read-time enforced.
* Expired values behave as cache misses.

> Note
> The physical row may remain briefly after expiration. TTL is soft expiration, not immediate guaranteed deletion.

---

# **18.6 Test 4 — `has()` Does Not Enforce TTL**

## **Purpose**

Confirms an important edge case: `has()` checks raw key existence, not TTL validity.

## **Code**

```js
import { idbPersistence } from "./storage.js";
import { assertEqual, delay, testDbName } from "./test-utils.js";

export async function testHasDoesNotRespectTtl() {
  const cache = idbPersistence({
    dbName: testDbName("has-ttl"),
  });

  await cache.set("ttl:key", "value", { ttl: 50 });

  await delay(80);

  const exists = await cache.has("ttl:key");
  const value = await cache.get("ttl:key");

  assertEqual(exists, true, "has() may still see expired key before sweep/delete");
  assertEqual(value, null, "get() should treat expired key as null");

  await cache.close();
}
```

## **Expected behavior**

```js
await cache.has("ttl:key"); // often true until cleanup
await cache.get("ttl:key"); // null
```

## **What this proves**

Use `get()` for TTL-aware checks.

> Warning
> Do not use `has()` to check whether a value is usable. Use `get()`.

---

# **18.7 Test 5 — Driver-Level `sweep()` Removes Expired Records**

## **Purpose**

Confirms that `sweep()` actively deletes expired primary-store records and returns a removal count.

## **Code**

```js
import { idbPersistence } from "./storage.js";
import { assert, delay, testDbName } from "./test-utils.js";

export async function testSweepRemovesExpired() {
  const cache = idbPersistence({
    dbName: testDbName("sweep"),
    indexes: {
      ttlIndex: true,
      tagIndex: true,
    },
  });

  await cache.set("expired:a", 1, { ttl: 30 });
  await cache.set("expired:b", 2, { ttl: 30 });
  await cache.set("alive:c", 3, { ttl: 10_000 });

  await delay(60);

  const removed = await cache.sweep();

  assert(removed >= 2, "sweep() should remove expired records");

  const alive = await cache.get("alive:c");
  assert(alive === 3, "Non-expired record should remain");

  await cache.close();
}
```

## **Expected behavior**

* `removed` is at least `2`.
* Non-expired records remain readable.

## **What this proves**

`sweep()` is the active cleanup method for expired primary-store records.

---

# **18.8 Test 6 — Tags and `scan({ index: "tag" })`**

## **Purpose**

Confirms tag metadata and tag-index scanning.

## **Code**

```js
import { idbPersistence } from "./storage.js";
import { assertEqual, testDbName } from "./test-utils.js";

export async function testTagScan() {
  const cache = idbPersistence({
    dbName: testDbName("tag-scan"),
    indexes: {
      ttlIndex: true,
      tagIndex: true,
    },
  });

  await cache.set("post:1", { id: 1 }, { tags: ["posts", "author:7"] });
  await cache.set("post:2", { id: 2 }, { tags: ["posts", "author:7"] });
  await cache.set("post:3", { id: 3 }, { tags: ["posts", "author:9"] });

  const rows = [];

  await cache.scan({
    index: "tag",
    range: "author:7",
    onChunk(chunk) {
      rows.push(...chunk);
    },
  });

  const keys = rows.map((row) => row.key).sort();

  assertEqual(keys.length, 2, "Expected two rows for author:7");
  assertEqual(keys[0], "post:1", "First tagged key should match");
  assertEqual(keys[1], "post:2", "Second tagged key should match");

  await cache.close();
}
```

## **Expected behavior**

`scan({ index: "tag", range: "author:7" })` returns rows for:

```txt
post:1
post:2
```

## **What this proves**

* Tags are written during `set()`.
* The `tags.by_tag` index can be scanned.
* `range` is meaningful for tag scans.

---

# **18.9 Test 7 — Prefix Clearing**

## **Purpose**

Confirms `clear(prefix)` deletes only matching primary-store keys.

## **Code**

```js
import { idbPersistence } from "./storage.js";
import { assertEqual, testDbName } from "./test-utils.js";

export async function testPrefixClear() {
  const cache = idbPersistence({
    dbName: testDbName("prefix-clear"),
  });

  await cache.set("api:user", { id: 1 });
  await cache.set("api:posts", [{ id: 1 }]);
  await cache.set("settings:theme", "dark");

  await cache.clear("api:");

  assertEqual(await cache.get("api:user"), null, "api:user should be cleared");
  assertEqual(await cache.get("api:posts"), null, "api:posts should be cleared");
  assertEqual(await cache.get("settings:theme"), "dark", "settings key should remain");

  await cache.close();
}
```

## **Expected behavior**

Only keys beginning with `api:` are removed.

## **What this proves**

Prefix clearing works through string-key ranges.

> Note
> Prefix clear does not fully clean chunk/tag debris. Use compaction for long-lived production stores.

---

# **18.10 Test 8 — Bulk `mset()` / `mget()` Order Preservation**

## **Purpose**

Confirms that `mget()` returns values in the same order as the input keys.

## **Code**

```js
import { idbPersistence } from "./storage.js";
import { assertDeepEqual, testDbName } from "./test-utils.js";

export async function testBulkOrder() {
  const cache = idbPersistence({
    dbName: testDbName("bulk-order"),
    scheduler: {
      mode: "microtask",
      sliceMs: 5,
    },
  });

  await cache.mset([
    ["bulk:a", 1],
    ["bulk:b", 2],
    ["bulk:c", 3],
  ]);

  const values = await cache.mget(["bulk:c", "bulk:a", "bulk:b"]);

  assertDeepEqual(values, [3, 1, 2], "mget() should preserve requested key order");

  await cache.close();
}
```

## **Expected behavior**

```js
await cache.mget(["bulk:c", "bulk:a", "bulk:b"]);
// [3, 1, 2]
```

## **What this proves**

`mget()` is positional and order-preserving.

---

# **18.11 Test 9 — Chunking Large Payloads**

## **Purpose**

Confirms that large payloads can round-trip when chunking is forced with a small `maxChunkBytes`.

## **Code**

```js
import { idbPersistence } from "./storage.js";
import { assertEqual, testDbName } from "./test-utils.js";

export async function testChunkedPayloadRoundTrip() {
  const cache = idbPersistence({
    dbName: testDbName("chunked"),
    payload: {
      maxChunkBytes: 512,
      useCompression: false,
      useEncryption: false,
    },
  });

  const large = {
    text: "x".repeat(10_000),
  };

  await cache.set("large:value", large);

  const loaded = await cache.get("large:value");

  assertEqual(loaded.text.length, large.text.length, "Chunked text length should match");
  assertEqual(loaded.text, large.text, "Chunked text content should match");

  await cache.close();
}
```

## **Expected behavior**

Large value round-trips successfully.

## **What this proves**

* Chunk write path works.
* Chunk read/reassembly path works.
* Checksum survives chunking.

---

# **18.12 Test 10 — Compression Round Trip**

## **Purpose**

Confirms that compression works when requested and supported.

## **Code**

```js
import { idbPersistence } from "./storage.js";
import { assertEqual, testDbName } from "./test-utils.js";

export async function testCompressionRoundTrip() {
  const cache = idbPersistence({
    dbName: testDbName("compression"),
    payload: {
      maxChunkBytes: 512 * 1024,
      useCompression: true,
      useEncryption: false,
    },
  });

  const value = {
    repeated: "hello ".repeat(2000),
  };

  await cache.set("compressed:value", value, {
    compress: true,
  });

  const loaded = await cache.get("compressed:value");

  assertEqual(loaded.repeated, value.repeated, "Compressed value should round-trip");

  await cache.close();
}
```

## **Expected behavior**

Value round-trips whether compression is applied or silently skipped.

## **What this proves**

* The driver remains usable with `useCompression: true`.
* Compression is best-effort and does not break basic reads.

## **Optional raw-record inspection**

```js
let record = null;

await cache.withTxn((tx) => new Promise((resolve) => {
  const req = tx.objectStore("kv").get("compressed:value");
  req.onsuccess = () => {
    record = req.result || null;
    resolve();
  };
  req.onerror = () => resolve();
}), "readonly");

console.log("Compression metadata:", record?.cmp);
```

If compression succeeded, `record.cmp` should be:

```js
"gzip"
```

If unsupported or skipped, it may be absent.

---

# **18.13 Test 11 — Encryption Round Trip + Metadata Verification**

## **Purpose**

Confirms encrypted values round-trip and verifies that encryption metadata exists.

## **Code**

```js
import { idbPersistence } from "./storage.js";
import { assert, assertDeepEqual, testDbName } from "./test-utils.js";

export async function testEncryptionRoundTrip() {
  if (!globalThis.crypto?.subtle) {
    console.warn("Skipping encryption test: crypto.subtle unavailable");
    return;
  }

  const key = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );

  const cache = idbPersistence({
    dbName: testDbName("encryption"),
    payload: {
      maxChunkBytes: 512 * 1024,
      useCompression: false,
      useEncryption: true,
    },
    crypto: {
      key,
      ivBytes: 12,
    },
  });

  const value = {
    secure: true,
    message: "encrypted cache payload",
  };

  await cache.set("secure:value", value);

  const loaded = await cache.get("secure:value");
  assertDeepEqual(loaded, value, "Encrypted value should round-trip");

  let rawRecord = null;

  await cache.withTxn((tx) => new Promise((resolve) => {
    const req = tx.objectStore("kv").get("secure:value");
    req.onsuccess = () => {
      rawRecord = req.result || null;
      resolve();
    };
    req.onerror = () => resolve();
  }), "readonly");

  assert(
    rawRecord?.enc?.alg === "AES-GCM",
    "Encrypted record should include AES-GCM metadata"
  );

  await cache.close();
}
```

## **Expected behavior**

* `get()` returns the original object.
* Raw record includes:

```js
{
  enc: {
    alg: "AES-GCM",
    iv: "..."
  }
}
```

## **What this proves**

* AES-GCM encryption can work in the target runtime.
* The configured key can decrypt what it encrypted.
* Encryption metadata is present.

> Warning
> This test is important because encryption failures are best-effort. A passing `set()` alone is not enough to prove data was encrypted.

---

# **18.14 Test 12 — Broadcast Message Emission**

## **Purpose**

Confirms that mutation events are posted to `BroadcastChannel`.

## **Code**

```js
import { idbPersistence } from "./storage.js";
import { assert, delay, testDbName } from "./test-utils.js";

export async function testBroadcastEmission() {
  if (typeof BroadcastChannel !== "function") {
    console.warn("Skipping broadcast test: BroadcastChannel unavailable");
    return;
  }

  const dbName = testDbName("broadcast");
  const received = [];

  const bc = new BroadcastChannel("rnr-idb");

  bc.addEventListener("message", (event) => {
    const msg = event.data;
    if (msg && msg.db === dbName) {
      received.push(msg);
    }
  });

  const cache = idbPersistence({
    dbName,
    channel: "rnr-idb",
  });

  await cache.set("broadcast:key", 1);
  await cache.del("broadcast:key");
  await cache.clear();

  await delay(50);

  assert(
    received.some((msg) => msg.type === "set" && msg.key === "broadcast:key"),
    "Expected set broadcast"
  );

  assert(
    received.some((msg) => msg.type === "del" && msg.key === "broadcast:key"),
    "Expected del broadcast"
  );

  assert(
    received.some((msg) => msg.type === "clear"),
    "Expected clear broadcast"
  );

  bc.close();
  await cache.close();
}
```

## **Expected behavior**

Received messages include:

```js
{ type: "set", key: "broadcast:key" }
{ type: "del", key: "broadcast:key" }
{ type: "clear" }
```

Each message also includes:

```js
{
  db: dbName,
  t: Date.now()
}
```

## **What this proves**

* Driver broadcasts are emitted.
* Native `BroadcastChannel` listener receives payload through `event.data`.

---

# **18.15 Test 13 — `withTxn()` Raw Inspection**

## **Purpose**

Confirms that `withTxn()` gives access to raw IndexedDB records.

## **Code**

```js
import { idbPersistence } from "./storage.js";
import { assert, testDbName } from "./test-utils.js";

export async function testWithTxnRawRecord() {
  const cache = idbPersistence({
    dbName: testDbName("with-txn"),
  });

  await cache.set("raw:key", { value: 123 }, {
    ttl: 60_000,
    tags: ["raw-test"],
  });

  let raw = null;
  let meta = null;

  await cache.withTxn((tx) => new Promise((resolve) => {
    const kvReq = tx.objectStore("kv").get("raw:key");
    const metaReq = tx.objectStore("meta").get("raw:key");

    kvReq.onsuccess = () => {
      raw = kvReq.result || null;
    };

    metaReq.onsuccess = () => {
      meta = metaReq.result || null;
    };

    metaReq.onerror = () => resolve();
    kvReq.onerror = () => resolve();

    // Small delay through microtask is okay here; both IDB requests are created immediately.
    Promise.resolve().then(resolve);
  }), "readonly");

  assert(raw && raw.key === "raw:key", "Raw KV record should exist");
  assert(meta && meta.tags.includes("raw-test"), "Meta tags should exist");

  await cache.close();
}
```

## **Expected behavior**

* Raw KV record exists.
* Meta row exists.
* Tags appear in meta.

## **What this proves**

`withTxn()` can be used for diagnostics and low-level record inspection.

> Warning
> Keep transaction callbacks short. IndexedDB transactions can become inactive if you wait across longer task boundaries.

---

# **18.16 Test 14 — Snapshot Export for Simple JSON Entries**

## **Purpose**

Confirms snapshot export works for simple, uncompressed, unencrypted, non-chunked JSON entries.

## **Code**

```js
import {
  idbPersistence,
  exportIDBSnapshot,
} from "./storage.js";

import { assert, testDbName } from "./test-utils.js";

export async function testSimpleSnapshotExport() {
  const dbName = testDbName("snapshot-simple");

  const cache = idbPersistence({
    dbName,
    payload: {
      maxChunkBytes: 512 * 1024,
      useCompression: false,
      useEncryption: false,
    },
  });

  await cache.set("snap:a", { a: 1 });
  await cache.set("snap:b", { b: 2 });

  const json = await exportIDBSnapshot(dbName, {
    prefix: "snap:",
    limitBytes: 100_000,
  });

  const rows = JSON.parse(json);

  assert(Array.isArray(rows), "Snapshot should be an array");
  assert(rows.length >= 2, "Snapshot should contain rows");
  assert(rows.some((row) => row.key === "snap:a"), "Snapshot should include snap:a");
  assert(rows.some((row) => row.key === "snap:b"), "Snapshot should include snap:b");

  await cache.close();
}
```

## **Expected behavior**

Snapshot contains rows for `snap:a` and `snap:b`.

## **What this proves**

Snapshot export is useful for simple JSON payloads.

---

# **18.17 Test 15 — Snapshot Export Limitation for Chunked Values**

## **Purpose**

Documents and verifies a known limitation: `exportIDBSnapshot()` may export `value: null` for chunked entries because the deeper decode helper is not module-scoped.

## **Code**

```js
import {
  idbPersistence,
  exportIDBSnapshot,
} from "./storage.js";

import { assert, testDbName } from "./test-utils.js";

export async function testSnapshotChunkedLimitation() {
  const dbName = testDbName("snapshot-chunked");

  const cache = idbPersistence({
    dbName,
    payload: {
      maxChunkBytes: 128,
      useCompression: false,
      useEncryption: false,
    },
  });

  await cache.set("snap:large", {
    text: "x".repeat(5000),
  });

  const json = await exportIDBSnapshot(dbName, {
    prefix: "snap:",
    limitBytes: 100_000,
  });

  const rows = JSON.parse(json);
  const row = rows.find((item) => item.key === "snap:large");

  assert(row, "Snapshot should include the chunked key");

  // Current implementation may produce null for chunked decode.
  console.log("Chunked snapshot row:", row);

  await cache.close();
}
```

## **Expected behavior**

The row may exist with:

```js
{
  key: "snap:large",
  value: null
}
```

## **What this proves**

Snapshot export should not be treated as a universal backup mechanism for chunked/compressed/encrypted entries.

---

# **18.18 Test 16 — Maintenance Helpers: `listIDBKeys()` + `compactIDB()`**

## **Purpose**

Confirms basic maintenance helper behavior.

## **Code**

```js
import {
  idbPersistence,
  listIDBKeys,
  compactIDB,
} from "./storage.js";

import { assert, testDbName } from "./test-utils.js";

export async function testMaintenanceHelpers() {
  const dbName = testDbName("maintenance");

  const cache = idbPersistence({
    dbName,
  });

  await cache.set("maint:a", 1);
  await cache.set("maint:b", 2);
  await cache.set("other:c", 3);

  const keys = await listIDBKeys(dbName, {
    store: "kv",
    prefix: "maint:",
  });

  assert(keys.includes("maint:a"), "Expected maint:a key");
  assert(keys.includes("maint:b"), "Expected maint:b key");
  assert(!keys.includes("other:c"), "Did not expect other:c key");

  const result = await compactIDB(dbName);

  assert(
    typeof result.freed === "number",
    "compactIDB() should return a freed byte count"
  );

  await cache.close();
}
```

## **Expected behavior**

* `listIDBKeys()` returns matching prefixed keys.
* `compactIDB()` returns `{ freed: number }`.

## **What this proves**

Maintenance helpers can open and inspect the database independently of a long-lived driver.

---

# **18.19 Full Browser Smoke Test Runner**

This is a simple runner you can paste into a dev page.

```js
import {
  testBasicRoundTrip,
  testMissingKeyReturnsNull,
  testTtlSoftExpiration,
  testHasDoesNotRespectTtl,
  testSweepRemovesExpired,
  testTagScan,
  testPrefixClear,
  testBulkOrder,
  testChunkedPayloadRoundTrip,
  testCompressionRoundTrip,
  testEncryptionRoundTrip,
  testBroadcastEmission,
  testWithTxnRawRecord,
  testSimpleSnapshotExport,
  testSnapshotChunkedLimitation,
  testMaintenanceHelpers,
} from "./storage-tests.js";

const tests = [
  testBasicRoundTrip,
  testMissingKeyReturnsNull,
  testTtlSoftExpiration,
  testHasDoesNotRespectTtl,
  testSweepRemovesExpired,
  testTagScan,
  testPrefixClear,
  testBulkOrder,
  testChunkedPayloadRoundTrip,
  testCompressionRoundTrip,
  testEncryptionRoundTrip,
  testBroadcastEmission,
  testWithTxnRawRecord,
  testSimpleSnapshotExport,
  testSnapshotChunkedLimitation,
  testMaintenanceHelpers,
];

for (const test of tests) {
  const name = test.name;

  try {
    await test();
    console.log(`✅ ${name}`);
  } catch (error) {
    console.error(`❌ ${name}`, error);
  }
}
```

---

# **18.20 Conformance Checklist**

Before considering your app’s storage layer production-ready, verify:

## **Core behavior**

* [ ] Basic `set()` / `get()` round-trip works.
* [ ] Missing keys return `null`.
* [ ] TTL values expire as expected.
* [ ] `has()` is not used for TTL-aware checks.
* [ ] `sweep()` removes expired records.

## **Bulk and scan behavior**

* [ ] `mget()` preserves key order.
* [ ] `mset()` is treated as non-atomic.
* [ ] `scan()` is consumed via `onChunk()`.
* [ ] Tag scans work when `tagIndex` is enabled.
* [ ] Prefix clearing works for your key namespaces.

## **Payload behavior**

* [ ] Chunked large payloads round-trip.
* [ ] Compression round-trips or safely skips in unsupported browsers.
* [ ] Encryption round-trips where enabled.
* [ ] Encryption metadata is verified for sensitive deployments.

## **Operational behavior**

* [ ] `onError` is wired to real logging.
* [ ] `listIDBKeys()` works for diagnostics.
* [ ] `compactIDB()` runs without errors.
* [ ] Snapshot export limitations are understood.
* [ ] Broadcast messages are consumed using `event.data`.

## **Fallback behavior**

* [ ] App behaves correctly when `available()` is `false`.
* [ ] SSR or restricted environments treat storage as memory-only.
* [ ] Cache misses trigger refetch/recompute paths.

---

# **18.21 Chapter Summary**

This chapter gave you a complete verification toolkit for `storage.js`.

The most important tests are:

```txt
Basic round-trip
TTL expiry
has() vs get()
Tag scan
Prefix clear
Chunked payload
Encryption verification
Broadcast event.data handling
Maintenance helpers
Snapshot limitations
```

RawNode Reactive Storage is easiest to trust when you test it as a **cache layer**:

* writes are best-effort
* reads may return `null`
* expired data behaves like a miss
* maintenance is part of normal operations
* browser capabilities shape optional features

---

# **CHAPTER 18 COMPLETE**

Reply: **“Begin Chapter 19”** to continue.

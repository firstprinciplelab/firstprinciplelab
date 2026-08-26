# **RawNode Reactive — storage.js Documentation**

## **CHAPTER 15 — Maintenance, Introspection & Operational Utilities**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter documents the **maintenance + introspection** helpers exported by:

`resources/assets/js/reactive/libs/storage.js`

These helpers are the “ops toolkit” for RawNode Reactive Storage:

* **Quota/usage monitoring** (best-effort origin estimate)
* **Compaction** (prune orphan chunks + stale tag rows)
* **TTL sweeping** (remove expired records)
* **Key inspection** (list keys by store/prefix)
* **Snapshot export/import** (JSON dump/restore of decoded values)
* **Cross-tab notifications** (BroadcastChannel subscription helper)

They’re designed to be **standalone** utilities: they open the DB, do work, and close it—so you can run them from admin screens, devtools, diagnostics panels, or background maintenance jobs.

> Note
> These functions are **not a replacement** for the driver-level API (`idbPersistence().sweep()`, etc.). Think of them as **“out-of-band” tools** that can operate without holding a long-lived driver instance.

---

# **2. Mental Model: “Out-of-Band Maintenance”**

## **2.1 What these utilities operate on**

The `idbPersistence()` driver creates/uses a small schema of stores:

* `kv` — primary record store (values, chunk references, TTL)
* `chunks` — chunk storage for large payloads
* `meta` — metadata rows (tags, size, savedAt)
* `tags` — tag-to-key mapping rows

The maintenance helpers assume these **default store names** (`kv`, `chunks`, `meta`, `tags`).

> Warning
> If your app uses `idbPersistence({ store: "custom" })`, most of the maintenance helpers in this chapter will **not** see that store, because several are hard-coded to `"kv"`. Use driver-level APIs or adjust your operational tooling accordingly.

## **2.2 Flow diagram**

```txt
┌───────────────────────────────┐
│ App / DevTools / Admin UI     │
└───────────────┬───────────────┘
                │ calls
                ▼
┌───────────────────────────────┐
│ Maintenance helpers (Chapter 15)
│  - estimateIDBUsage()          │
│  - compactIDB()                │
│  - sweepExpired()              │
│  - listIDBKeys()               │
│  - exportIDBSnapshot()         │
│  - importIDBSnapshot()         │
│  - onIDBBroadcast()            │
└───────────────┬───────────────┘
                │ open/scan/mutate/close
                ▼
┌───────────────────────────────┐
│ IndexedDB database             │
│  stores: kv, chunks, meta, tags│
└───────────────────────────────┘
```

---

# **3. Public API Overview**

## **3.1 API surface table (maintenance utilities only)**

| Export              | Type                                                                                            | Purpose                                             | Stability                 |
| ------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------- |
| `estimateIDBUsage`  | `() => Promise<{ usage:number, quota:number\|undefined }>`                                      | Best-effort origin storage estimate                 | ✅ Confirmed               |
| `compactIDB`        | `(dbName?:string, opts?:object) => Promise<{ freed:number }>`                                   | Prune orphan chunks + stale tag rows                | ✅ Confirmed               |
| `sweepExpired`      | `(dbName?:string, opts?:{ now?:number }) => Promise<{ removed:number }>`                        | Delete expired rows from `kv`                       | ✅ Confirmed               |
| `listIDBKeys`       | `(dbName?:string, opts?:{ store?:string, prefix?:string, limit?:number }) => Promise<string[]>` | List keys by store/prefix                           | ✅ Confirmed               |
| `exportIDBSnapshot` | `(dbName?:string, opts?:{ prefix?:string, limitBytes?:number }) => Promise<string>`             | Export JSON snapshot of `{key,value}` rows          | ⚠️ Has known limitations  |
| `importIDBSnapshot` | `(dbName:string, payload:string, opts?:object) => Promise<void>`                                | Import a snapshot produced by `exportIDBSnapshot()` | ✅ Confirmed (opts unused) |
| `onIDBBroadcast`    | `(dbName:string, handler:(msg:any)=>void) => () => void`                                        | Subscribe to cross-tab driver broadcasts            | ⚠️ Needs verification     |
| `__test`            | `{ adler32:(u8:Uint8Array)=>number }`                                                           | Test-only export of checksum helper                 | 🧪 Private/Test-only      |

> Tip
> For driver behavior (chunking, encryption, compression, tag indexing, TTL semantics), refer to the `idbPersistence()` chapters—this chapter focuses strictly on the **free functions** at the bottom of the module.

---

# **4. API Reference: Maintenance & Introspection Helpers**

## **4.1 `estimateIDBUsage()`**

### **Signature**

```js
export async function estimateIDBUsage(): Promise<{ usage: number, quota: number | undefined }>
```

### **What it does**

Attempts to read the browser’s best-effort estimate for:

* `usage` (bytes used by the origin)
* `quota` (bytes available for the origin), if provided by the UA

Implementation uses `navigator.storage.estimate()` when available, otherwise returns `{ usage: 0, quota: undefined }`.

### **Returns**

* `{ usage, quota }`

  * `usage` is coerced to an integer via `usage | 0` (so it’s a 32-bit integer).
  * `quota` may be `undefined`.

### **Environment**

* ✅ Browser-friendly
* ✅ SSR-safe (returns fallback values if the API or `navigator` isn’t available)

### **Examples**

**Example A — show a quota banner**

```js
import { estimateIDBUsage } from "./storage.js";

const { usage, quota } = await estimateIDBUsage();
if (quota) {
  const pct = Math.round((usage / quota) * 100);
  console.log(`Storage: ${pct}% (${usage} / ${quota} bytes)`);
} else {
  console.log(`Storage used: ${usage} bytes (quota unavailable)`);
}
```

**Example B — simple “warn when high” policy**

```js
import { estimateIDBUsage } from "./storage.js";

const { usage, quota } = await estimateIDBUsage();
if (quota && usage / quota > 0.85) {
  console.warn("Storage usage is above 85% — consider compaction/sweep.");
}
```

### **Gotchas**

* This is **origin-wide**, not “just this database”. It ignores the `dbName` comment parameter.

---

## **4.2 `compactIDB(dbName, opts)`**

### **Signature**

```js
export async function compactIDB(
  dbName = "rawnode-reactive-cache",
  opts = {}
): Promise<{ freed: number }>
```

### **What it does**

A best-effort compaction pass that:

1. Scans the `"kv"` store and collects all chunk keys referenced by records (`rec.chunks[]`).
2. Deletes orphan chunk records from `"chunks"` (chunk rows whose `ck` key is not referenced).
3. Deletes stale rows from `"tags"` where the corresponding `"meta"` record does not exist.

It returns an approximate number of bytes freed from orphan chunks (`freed`).

### **Returns**

* `{ freed: number }` — bytes freed (integer)

### **Side effects**

* Deletes records from `"chunks"` and `"tags"` (and thereby changes your DB contents).

### **Environment**

* ✅ Browser-only when IndexedDB exists
* ✅ SSR-safe: if IDB is unavailable it returns `{ freed: 0 }`

### **Options**

`opts` is accepted and forwarded internally, but **currently not used** by the scan helper (so you should treat it as a future hook, not a current feature).

| Option | Type     | Default | Meaning                         | Notes               |
| ------ | -------- | ------: | ------------------------------- | ------------------- |
| `opts` | `object` |    `{}` | Reserved for future scan/limits | ⚠️ Currently unused |

### **Examples**

**Example A — compact on demand (settings screen)**

```js
import { compactIDB } from "./storage.js";

const { freed } = await compactIDB("rawnode-reactive-cache");
console.log(`Compaction freed ~${freed} bytes`);
```

**Example B — compact after a quota warning**

```js
import { estimateIDBUsage, compactIDB } from "./storage.js";

const { usage, quota } = await estimateIDBUsage();
if (quota && usage / quota > 0.9) {
  const r = await compactIDB("rawnode-reactive-cache");
  console.log("Compaction result:", r);
}
```

### **Gotchas & best practices**

* **Hard-coded store names:** it always scans `"kv"` and mutates `"chunks"`, `"tags"`, `"meta"`. If you used a different primary store name in `idbPersistence({ store })`, this compactor won’t see it.
* Compaction is O(N) in number of records/chunks/tags. Run it during **idle**, not during hot UI interactions.

---

## **4.3 `sweepExpired(dbName, opts)`**

### **Signature**

```js
export async function sweepExpired(
  dbName = "rawnode-reactive-cache",
  opts = {}
): Promise<{ removed: number }>
```

### **What it does**

Deletes expired cache entries from the `"kv"` store.

* Uses `opts.now` if provided, otherwise `Date.now()`.
* Attempts to use the TTL index (`"by_expiresAt"`) if present.
* Iterates all records with `expiresAt <= now` and deletes them.

### **Options**

| Option | Type     |      Default | Meaning                                                   | Notes                               |
| ------ | -------- | -----------: | --------------------------------------------------------- | ----------------------------------- |
| `now`  | `number` | `Date.now()` | Treat entries expired at/before this timestamp as expired | Useful for tests or “sweep as of X” |

### **Returns**

* `{ removed: number }` — count of deleted rows

### **Side effects**

* Deletes rows from `"kv"`.

### **Environment**

* ✅ Browser-only when IndexedDB exists
* ✅ SSR-safe: returns `{ removed: 0 }` when IDB is unavailable

### **Examples**

**Example A — sweep on startup**

```js
import { sweepExpired } from "./storage.js";

await sweepExpired("rawnode-reactive-cache");
```

**Example B — sweep using a custom timestamp (testing)**

```js
import { sweepExpired } from "./storage.js";

const NOW = Date.now();
const { removed } = await sweepExpired("rawnode-reactive-cache", { now: NOW });
console.log("Removed:", removed);
```

### **Gotchas**

* This function is hard-coded to operate on `"kv"`. If your driver uses a custom store name, use `idbPersistence({ store: "..." }).sweep()` instead (driver-level API).

---

## **4.4 `listIDBKeys(dbName, opts)`**

### **Signature**

```js
export async function listIDBKeys(
  dbName = "rawnode-reactive-cache",
  opts = {}
): Promise<string[]>
```

### **What it does**

Lists keys from a given store, optionally filtering by a string prefix and stopping at a limit.

* Defaults:

  * `store: "kv"`
  * `prefix: ""`
  * `limit: Infinity`

### **Options**

| Option     | Type     |           Default | Meaning                                                  | Notes                                     |
| ---------- | -------- | ----------------: | -------------------------------------------------------- | ----------------------------------------- |
| `store`    | `string` |            `"kv"` | Which store to scan                                      | Any store name present in the DB          |
| `prefix`   | `string` |              `""` | Only include keys where `String(key).startsWith(prefix)` | Prefix match is string-based              |
| `limit`    | `number` |        `Infinity` | Stop after collecting this many keys                     | Useful to cap work                        |
| `budgetMs` | `number` | `__SCHED.sliceMs` | Intended scan budget                                     | ⚠️ Passed internally but currently unused |

### **Returns**

* `string[]` — keys coerced to strings

### **Examples**

**Example A — list the first 50 cache keys**

```js
import { listIDBKeys } from "./storage.js";

const keys = await listIDBKeys("rawnode-reactive-cache", { limit: 50 });
console.log(keys);
```

**Example B — list keys for a prefix namespace**

```js
import { listIDBKeys } from "./storage.js";

const keys = await listIDBKeys("rawnode-reactive-cache", {
  store: "kv",
  prefix: "user:",
  limit: 200,
});

console.log("User cache keys:", keys);
```

### **Gotchas**

* Prefix filtering is performed on `String(key)`. If your keys are not strings, the prefix logic still runs after coercion.

---

## **4.5 `exportIDBSnapshot(dbName, opts)`**

### **Signature**

```js
export async function exportIDBSnapshot(
  dbName = "rawnode-reactive-cache",
  opts = {}
): Promise<string>
```

### **What it does**

Produces a JSON string representing an array of entries:

```ts
type SnapshotRow = { key: any; value: any };
type SnapshotPayload = SnapshotRow[];
```

Key behaviors:

* Iterates the `"kv"` store (optionally restricted to a prefix key range).
* Skips entries that are **expired** at export time.
* Attempts to decode stored values into JS values.
* Enforces a rough size budget (`limitBytes`) based on JSON string length of each `{key,value}` entry.
* Returns `JSON.stringify(rows)`.

### **Options**

| Option       | Type     |    Default | Meaning                                                     | Notes                              |             |
| ------------ | -------- | ---------: | ----------------------------------------------------------- | ---------------------------------- | ----------- |
| `prefix`     | `string` |       `""` | Only export keys within `[prefix, prefix + "\uffff"]`       | Uses an `IDBKeyRange.bound()` scan |             |
| `limitBytes` | `number` | `Infinity` | Stop adding entries when JSON size would exceed this budget | Value is coerced via `             | 0` (32-bit) |

> Warning
> `limitBytes` is coerced using `| 0`, meaning it becomes a **32-bit signed int**. Very large limits can wrap and may effectively become `0`.

### **Returns**

* A JSON string representing an array of `{ key, value }` objects.

### **Side effects**

* None intended (read-only).
* It *does* open additional read transactions to fetch chunk data if the record is chunked.

### **✅ Confirmed limitations from the current code**

1. **Chunked values may export as `null`.**
   The function attempts to decode chunked payloads via `decodeValue(joined, rec)`, but `decodeValue` is scoped inside `idbPersistence()` and is **not available** at module scope. This causes decode failures and leaves `val` as `null`.

2. **Compressed/encrypted values may export as `null`.**
   Inline decoding tries JSON parsing first; if that fails, it falls back to `decodeValue(...)` (same scoping issue), which can fail and leave `val = null`.

3. **Decode errors do not “skip the row.”**
   Despite the comment, on decode error the row is still exported with `{ value: null }`.

### **Examples**

**Example A — export a lightweight debug snapshot**

```js
import { exportIDBSnapshot } from "./storage.js";

const json = await exportIDBSnapshot("rawnode-reactive-cache", {
  prefix: "user:",
  limitBytes: 200_000, // ~200KB budget
});

console.log(json); // store it, download it, or send to support tooling
```

**Example B — export and parse the payload immediately**

```js
import { exportIDBSnapshot } from "./storage.js";

const payload = await exportIDBSnapshot("rawnode-reactive-cache", { limitBytes: 500_000 });
const rows = JSON.parse(payload);

for (const { key, value } of rows) {
  if (value === null) {
    console.warn("Snapshot row could not be decoded:", key);
  }
}
```

### **Operational best practices**

* Treat snapshots as **sensitive** data. If your cache contains auth/user payloads, the snapshot may expose them (when decoding succeeds).
* Use `prefix` to keep exports small and targeted.

---

## **4.6 `importIDBSnapshot(dbName, payload, opts)`**

### **Signature**

```js
export async function importIDBSnapshot(
  dbName: string,
  payload: string,
  opts = {}
): Promise<void>
```

### **What it does**

* Parses `payload` as JSON.
* Creates a driver using:

```js
idbPersistence({
  dbName,
  scheduler: { mode: __SCHED.mode, sliceMs: __SCHED.sliceMs }
})
```

* Calls `driver.mset(rows.map(({ key, value }) => [key, value]))`.

### **Important behaviors**

* Imports **only key/value**.
* Does **not** restore TTL, tags, compression flags, etc.
* Does **not** clear existing data first (it overwrites keys included in the snapshot).
* If `payload` fails to parse, it imports nothing.

### **Options**

`opts` is accepted but **currently unused**.

| Option | Type     | Default | Meaning                             | Notes               |
| ------ | -------- | ------: | ----------------------------------- | ------------------- |
| `opts` | `object` |    `{}` | Reserved for future import controls | ⚠️ Currently unused |

### **Examples**

**Example A — restore a snapshot**

```js
import { importIDBSnapshot } from "./storage.js";

const payload = `[{"key":"user:1","value":{"id":1,"name":"A"}}]`;
await importIDBSnapshot("rawnode-reactive-cache", payload);
```

**Example B — “seed defaults” without wiping the cache**

```js
import { exportIDBSnapshot, importIDBSnapshot } from "./storage.js";

// Export existing
const before = JSON.parse(await exportIDBSnapshot("rawnode-reactive-cache"));

// Add seed rows if missing
before.push({ key: "app:seededAt", value: Date.now() });

// Import back (overwrites only keys present in payload)
await importIDBSnapshot("rawnode-reactive-cache", JSON.stringify(before));
```

### **Gotchas**

* If your snapshot contains `{ value: null }` rows (see export limitations), importing will store `null` as the value.

---

## **4.7 `onIDBBroadcast(dbName, handler)`**

### **Signature**

```js
export function onIDBBroadcast(
  dbName: string,
  handler: (msg: any) => void
): () => void
```

### **What it does**

* Creates `new BroadcastChannel("rnr-idb")` (hard-coded channel name)
* Adds an event listener for `"message"`
* If the received message object has `m.db === dbName`, calls your handler

Returns an `unsubscribe()` function that removes the listener and closes the channel.

### **⚠️ Needs verification (important)**

In standard browsers, `BroadcastChannel` delivers a `MessageEvent` where the payload is in `event.data`, not on the event object directly.

This helper checks `m.db`, not `m.data.db`, which means it may **never call your handler** in spec-compliant implementations.

### **Examples**

**Example A — using `onIDBBroadcast` as implemented (best-effort)**

```js
import { onIDBBroadcast } from "./storage.js";

const off = onIDBBroadcast("rawnode-reactive-cache", (msg) => {
  console.log("Broadcast received:", msg);
});

// later
off();
```

**Example B — recommended workaround using the native API directly**

```js
const bc = new BroadcastChannel("rnr-idb");

bc.onmessage = (event) => {
  const msg = event.data; // <-- spec-compliant access
  if (msg && msg.db === "rawnode-reactive-cache") {
    console.log("IDB event:", msg.type, msg.key);
  }
};

// later
bc.close();
```

### **Gotchas**

* Channel name is **hard-coded** to `"rnr-idb"`. If your `idbPersistence({ channel })` uses a different channel, this helper will not listen to it.

---

## **4.8 `__test`**

### **Signature**

```js
export const __test = { adler32 }
```

### **What it is**

A small test-only export that exposes the internal `adler32(u8)` checksum implementation as a pure function.

> Note
> This is intended for **tests** and verification tooling, not for application-level use.

### **Examples**

**Example A — checksum a payload**

```js
import { __test } from "./storage.js";

const u8 = new TextEncoder().encode("hello");
console.log(__test.adler32(u8));
```

**Example B — detect accidental mutation**

```js
import { __test } from "./storage.js";

const enc = new TextEncoder();
const a = enc.encode("data-v1");
const b = enc.encode("data-v2");

console.log("v1:", __test.adler32(a));
console.log("v2:", __test.adler32(b));
```

---

# **5. Operational Playbook (Practical Patterns)**

## **5.1 Safe maintenance cadence**

A realistic pattern that won’t disrupt UI:

* On startup:

  * `sweepExpired()`
* When usage is high:

  * `compactIDB()`
* For diagnostics:

  * `listIDBKeys()` + `exportIDBSnapshot(prefix, limitBytes)`

```js
import { estimateIDBUsage, sweepExpired, compactIDB } from "./storage.js";

await sweepExpired("rawnode-reactive-cache");

const { usage, quota } = await estimateIDBUsage();
if (quota && usage / quota > 0.9) {
  await compactIDB("rawnode-reactive-cache");
}
```

## **5.2 “Support bundle” export (prefix-scoped)**

```js
import { exportIDBSnapshot } from "./storage.js";

const supportBundle = await exportIDBSnapshot("rawnode-reactive-cache", {
  prefix: "router:",
  limitBytes: 150_000,
});

// Attach `supportBundle` to a bug report
console.log(supportBundle);
```

> Warning
> If your cache uses chunking/compression/encryption heavily, exported values may appear as `null` (see §4.5 limitations).

---

# **6. Performance Notes**

* `compactIDB()` is effectively **O(N)** over:

  * number of `kv` records (to collect `chunks`)
  * number of `chunks` records (to delete orphans)
  * number of `tags` rows (to prune stale rows)
* `sweepExpired()` is **O(K)** where K is number of expired rows (best case with TTL index) and can degrade toward O(N) depending on index availability and distribution.
* `listIDBKeys()` is **O(N)** over the scanned store (though it can stop early with `limit`).

> Tip
> Run compaction/sweeps when the UI can tolerate background work (idle time, settings screen, post-navigation).

---

# **7. Security & Safety Notes**

* `exportIDBSnapshot()` emits a plaintext JSON snapshot of decoded values when decoding succeeds. Treat it like:

  * application logs
  * session dumps
  * sensitive export files
    Keep it out of untrusted channels.

* Even when values export as `null`, **key names** are still exported. If keys include user identifiers or sensitive info, consider prefix-scoping or filtering before sharing.

---

# **8. Summary**

In this chapter you gained the full operational toolkit for RawNode Reactive Storage:

* **Measure** origin storage (`estimateIDBUsage`)
* **Repair/compact** stale structures (`compactIDB`)
* **Sweep** expired TTL records (`sweepExpired`)
* **Inspect** keys (`listIDBKeys`)
* **Snapshot** and restore cache data (`exportIDBSnapshot` / `importIDBSnapshot`)
* **Listen** for cross-tab activity (with a recommended native workaround)

Source reference: 

---

Reply: **“Begin Chapter 16”** to continue.

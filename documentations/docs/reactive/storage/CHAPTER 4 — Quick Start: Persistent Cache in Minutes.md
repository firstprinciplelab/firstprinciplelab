# **RawNode Reactive — `resources/assets/js/reactive/libs/storage.js` Documentation**

## **CHAPTER 4 — Quick Start: Persistent Cache in Minutes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What You’ll Build in This Chapter**

By the end of this chapter, you’ll have a working **persistent key/value cache** powered by **IndexedDB**, with:

* ✅ `set()` / `get()` for arbitrary JS values (JSON by default)
* ✅ TTL expiration (`ttl` in milliseconds)
* ✅ Tagging (`tags`) + querying by tag
* ✅ Non-blocking bulk operations (`mset`, `scan`) via cooperative scheduling
* ✅ Automatic fallback to a memory driver when IndexedDB isn’t available

All examples below work as **native ES modules** (no bundler required). 

---

# **2. Pick Your Entry Point (Modern vs Legacy)**

This module ships **two** persistence APIs:

### **A) Modern driver (recommended): `idbPersistence()`**

Use this for **feature-rich caching**: TTL, tags, chunking, non-blocking scans, best-effort cross-tab broadcast, etc. 

### **B) Legacy driver (back-compat): `createIDBDriver()` (default export)**

Use this only when you need to keep older code working. It’s a minimal `{ save, load }` wrapper around a single object store. 

> Tip
> If you are starting fresh: **use `idbPersistence()`**. The legacy driver is intentionally tiny and doesn’t support TTL/tags/scan.

---

# **3. Browser Installation (ES Module)**

### **3.1 Minimal import**

```html
<script type="module">
  import createIDBDriver, {
    idbPersistence,
    configureIDBScheduler,
  } from "/resources/assets/js/reactive/libs/storage.js";

  console.log({ createIDBDriver, idbPersistence, configureIDBScheduler });
</script>
```

* The **default export** is the legacy `createIDBDriver`.
* The modern driver is the **named export** `idbPersistence`.

> Note
> This file is authored as a browser module (`/* eslint-env browser */`) and relies on browser APIs like IndexedDB, BroadcastChannel, and optional Compression/Crypto streams when available. 

---

# **4. The Smallest Useful Example (Modern Driver)**

### **4.1 A persistent cache with `set()` + `get()`**

```html
<script type="module">
  import { idbPersistence } from "/resources/assets/js/reactive/libs/storage.js";

  const cache = idbPersistence({
    dbName: "rnr-demo-cache",
  });

  await cache.set("greeting", { text: "Hello, RawNode!" });
  const val = await cache.get("greeting");

  console.log(val); // -> { text: "Hello, RawNode!" }
</script>
```

**What to expect:**

* The first time you run it, the DB is created (or upgraded) automatically.
* Values are serialized with JSON by default (unless you override `codec`).

> Note
> `get()` is **cache-first** behavior: if the record is missing, expired, or fails to decode, it returns `null` (and may call `onError`). 

---

# **5. Add TTL (Expiration) in One Line**

### **5.1 TTL is in milliseconds**

```html
<script type="module">
  import { idbPersistence } from "/resources/assets/js/reactive/libs/storage.js";

  const cache = idbPersistence({ dbName: "rnr-demo-cache" });

  // Store a token for 5 seconds:
  await cache.set("auth:token", "abc123", { ttl: 5_000 });

  console.log(await cache.get("auth:token")); // -> "abc123"

  // Wait >5s, then:
  // console.log(await cache.get("auth:token")); // -> null
</script>
```

**Important TTL behavior (✅ Confirmed):**

* TTL is stored as an absolute `expiresAt = Date.now() + ttl`. 
* Expired records are **soft-evicted**:

  * `get()` returns `null`
  * deletion is scheduled best-effort (driver tries to delete later) 

> Tip
> TTL eviction is cooperative; if you want to aggressively reclaim space, you’ll use `sweep()` (driver method) or `sweepExpired()` (maintenance helper) later.

---

# **6. Add Tags + Query by Tag**

Tags are designed for “invalidate everything related to X”, and for building higher-level cache layers.

### **6.1 Tagging entries**

```js
import { idbPersistence } from "/resources/assets/js/reactive/libs/storage.js";

const cache = idbPersistence({ dbName: "rnr-demo-cache" });

await cache.set("user:1", { id: 1, name: "Ada" }, { tags: ["user"] });
await cache.set("user:2", { id: 2, name: "Linus" }, { tags: ["user"] });
await cache.set("post:99", { id: 99, title: "Hello" }, { tags: ["post"] });
```

Under the hood, tags are stored in auxiliary stores (`meta`, `tags`) as part of the modern schema. 

### **6.2 Scanning by tag**

```js
import { idbPersistence } from "/resources/assets/js/reactive/libs/storage.js";

const cache = idbPersistence({ dbName: "rnr-demo-cache" });

await cache.scan({
  index: "tag",
  range: "user", // the tag value to match
  onChunk(rows) {
    // rows: Array<{ key: string, value: any }>
    console.log("chunk:", rows);
  },
});
```

**What’s confirmed by the code:**

* `scan({ index: "tag" })` uses the **`tags` store** + `by_tag` index when available. 
* `range` is treated as the **tag string** (it becomes `IDBKeyRange.only(String(range))`). 
* Results are delivered in **chunks** via `onChunk()` to stay non-blocking. 

> Warning
> `scan()`’s `range` parameter is **used for tag scanning** (matching a tag). It is **not applied** for TTL scanning in the current implementation. 

---

# **7. Non-Blocking by Default: Configure the Scheduler**

This module includes its own cooperative scheduler policy:

* `mode`: `"microtask"` (default), `"raf"`, or `"idle"`
* `sliceMs`: default `7` ms per slice 

### **7.1 Global policy for this module**

```js
import { configureIDBScheduler } from "/resources/assets/js/reactive/libs/storage.js";

// Smooth UI during heavy scans / bulk sets:
configureIDBScheduler({ mode: "raf", sliceMs: 8 });
```

This affects default time-slicing behavior for operations that intentionally yield (like chunk reads, `mget`, parts of `scan`, etc.).

> Note
> Each `idbPersistence()` instance derives its own internal policy from `opts.scheduler`, but defaults are aligned to the module’s global scheduler. 

---

# **8. Bulk Writes and Reads (Without Freezing)**

### **8.1 `mset()` + `mget()`**

```js
import { idbPersistence } from "/resources/assets/js/reactive/libs/storage.js";

const cache = idbPersistence({ dbName: "rnr-demo-cache" });

await cache.mset([
  ["cfg:theme", "dark"],
  ["cfg:lang", "en"],
  ["cfg:flags", { beta: true }, { ttl: 60_000, tags: ["cfg"] }],
]);

const [theme, lang, flags] = await cache.mget(["cfg:theme", "cfg:lang", "cfg:flags"]);
console.log({ theme, lang, flags });
```

* `mget()` runs `get()` across keys with a cooperative slice loop. 
* `mset()` writes entries sequentially, yielding between slices based on the scheduler. 

> Tip
> For best UX, keep bulk keys “prefix-grouped” (e.g. `cfg:*`, `user:*`, `post:*`) so you can `clear("cfg:")` efficiently later. 

---

# **9. SSR / No-IndexedDB Behavior (Memory Driver)**

If IndexedDB isn’t available, **`idbPersistence()` returns a memory driver** (Map-backed). It warns once and continues safely.

### **9.1 Detecting persistence availability**

```js
import { idbPersistence } from "/resources/assets/js/reactive/libs/storage.js";

const cache = idbPersistence({ dbName: "rnr-demo-cache" });

if (!cache.available()) {
  console.warn("Running with in-memory persistence only (no IndexedDB).");
}
```

* In IndexedDB mode: `available()` returns `true`.
* In memory fallback mode: `available()` returns `false`. 

> Note
> The memory driver supports the same top-level surface (`get/set/has/del/clear/mget/mset/scan/sweep/close/available/withTxn`), but `scan()` is simpler (it only supports prefix filtering + one-shot `onChunk`).

---

# **10. Legacy Quick Start (Default Export)**

If you’re maintaining older code that expects `{ save, load }`, use the legacy driver.

```js
import createIDBDriver from "/resources/assets/js/reactive/libs/storage.js";

const driver = createIDBDriver({
  dbName: "rnr-cache",
  storeName: "reactiveMap",
});

await driver.save("snapshot", { some: "state" });
console.log(await driver.load("snapshot")); // -> { some: "state" }
```

**Confirmed behaviors:**

* Uses IDB database version `1` and creates the object store if needed. 
* If IndexedDB isn’t available, it falls back to an in-memory Map stub. 

> Warning
> The legacy driver does **not** include TTL, tags, chunking, scanning, compaction, or broadcast hooks. It’s intentionally minimal. 

---

# **11. Quick Start Summary**

You now have everything needed to start persisting cache/state:

* Use **`idbPersistence()`** for modern caching features. 
* Add TTL via `{ ttl: ms }` and tags via `{ tags: [...] }`.
* Use `scan({ index: "tag", range: "..." })` for tag queries. 
* Tune non-blocking behavior via `configureIDBScheduler()` and/or per-driver `opts.scheduler`.
* SSR/no-IDB automatically degrades to a safe memory implementation. 

---

**Reply: “Begin Chapter 5” to continue.**

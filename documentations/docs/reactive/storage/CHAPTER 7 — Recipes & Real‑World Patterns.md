# **RawNode Reactive — `resources/assets/js/reactive/libs/storage.js` Documentation**

## **CHAPTER 7 — Recipes & Real‑World Patterns**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. What This Chapter Gives You**

This chapter is a set of **copy/paste-ready recipes** for using **RawNode Reactive Storage** in real applications.

The goal is to show how to combine:

* **`idbPersistence()`** (feature-rich IndexedDB driver)
* **scheduler policy** (microtask / RAF / idle)
* **TTL + tags**
* **bulk operations** (`mget`, `mset`, `scan`)
* **maintenance utilities** (`estimateIDBUsage`, `compactIDB`, `sweepExpired`, etc.)

…into patterns you can drop into:

* SPA/SDSPA navigation caching
* resource caching and prefetch
* cross-tab coherence
* SSR/hydration environments (graceful fallback)

> Note
> This chapter focuses on usage patterns. Full API signatures/options are documented earlier (see Chapter 5 + Chapter 6 in this doc set).

---

# **2. Recipe Index**

|  # | Pattern                                       | Core APIs Used                                             |
| -: | --------------------------------------------- | ---------------------------------------------------------- |
|  1 | Create a driver + basic KV caching            | `idbPersistence()`, `get`, `set`                           |
|  2 | TTL cache for fetch (API responses)           | `set({ ttl })`, `get`                                      |
|  3 | Tag-driven grouping + invalidation            | `set({ tags })`, `scan({ index:'tag' })`, `del`            |
|  4 | Prefix namespaces + scoped clearing           | key prefixing, `clear(prefix)`, `listIDBKeys`              |
|  5 | Prefetch bundles using bulk write             | `mset`, `mget`                                             |
|  6 | Streaming a large scan without UI jank        | `scan({ onChunk })`, scheduler policy                      |
|  7 | Large payload safety (chunking + compression) | `payload.maxChunkBytes`, `set({ compress:true })`          |
|  8 | Quota pressure strategy                       | `estimateIDBUsage`, `compactIDB`, `onError`                |
|  9 | Cross‑tab cache coherence                     | BroadcastChannel, `onIDBBroadcast` (best-effort)           |
| 10 | Snapshot export/import for debugging          | `exportIDBSnapshot`, `importIDBSnapshot`                   |
| 11 | SSR / No-IDB environments                     | `available()`, memory fallback, `createIDBDriver()` legacy |

---

# **3. Recipe 1 — Create a Driver + Basic KV Caching**

## **Scenario**

You want **persistent cache** across reloads: store any JSON-serializable value by key.

## **Code**

```js
import { idbPersistence } from "./storage.js";

const cache = idbPersistence({
  dbName: "rawnode-reactive-cache",
  store: "kv",
});

await cache.set("hello", { msg: "world", at: Date.now() });

const v = await cache.get("hello");
console.log(v); // → { msg: "world", at: 1700000000000 }

console.log(await cache.has("hello")); // → true

await cache.del("hello");
console.log(await cache.get("hello")); // → null
```

## **Explanation**

* `idbPersistence()` creates (or opens) an IndexedDB database and ensures core stores exist (`kv`, `meta`, `chunks`, `tags`).
* `set()` persists a record under `key`.
* `get()` returns the decoded value, or `null` if missing/expired/decode-failed.

## **Gotchas + Best Practices**

> Warning
> `set()` is **best-effort**: if a write fails, it calls `onError`, but it does not guarantee it will throw (it may resolve after handling errors). Treat `onError` as your “write failure signal”.

> Tip
> Call `await cache.close()` when you know the cache is no longer needed (for example, on teardown of a long-lived app shell).

---

# **4. Recipe 2 — TTL Cache for Fetch (API Responses)**

## **Scenario**

You want to cache fetch results for a limited time (TTL), so repeated navigation doesn’t re-download the same JSON.

## **Code**

```js
import { idbPersistence } from "./storage.js";

const cache = idbPersistence({ dbName: "app-cache" });

async function cachedJson(url, { ttlMs = 60_000 } = {}) {
  const key = `api:${url}`;

  const hit = await cache.get(key);
  if (hit != null) return hit;

  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const data = await res.json();
  await cache.set(key, data, { ttl: ttlMs });

  return data;
}

// Usage
const user = await cachedJson("/api/me", { ttlMs: 5 * 60_000 });
console.log(user);
```

## **Explanation**

* `set(key, value, { ttl })` stores an `expiresAt` timestamp internally.
* `get(key)` **soft-evicts**: if expired, it returns `null` and schedules a background delete.

## **Gotchas + Best Practices**

> Note
> TTL is “soft”: expired entries are **not guaranteed** to disappear immediately. The driver may delete later, but your app will still see `null` immediately.

> Tip
> Prefer **short TTLs** for volatile API responses, and use tags/prefixes for fast invalidation when the user logs out (see Recipe 3 + Recipe 4).

---

# **5. Recipe 3 — Tag‑Driven Grouping + Invalidation Workflows**

## **Scenario**

You want to group cached items by “tag” (like `user:42` or `route:/settings`) so you can invalidate them later.

## **Code**

```js
import { idbPersistence } from "./storage.js";

const cache = idbPersistence({
  dbName: "app-cache",
  indexes: { tagIndex: true },
});

// Save multiple keys under shared tags
await cache.set("user:42:profile", { id: 42, name: "Ava" }, { tags: ["user:42", "user"] });
await cache.set("user:42:prefs",   { theme: "dark" },        { tags: ["user:42"] });

// Scan by tag
const rows = [];
await cache.scan({
  index: "tag",
  range: "user:42",
  onChunk(chunk) {
    rows.push(...chunk);
  },
});

console.log(rows.map(r => r.key));
// → ["user:42:profile", "user:42:prefs"] (order depends on cursor order)

// Invalidate (delete) everything under user:42
for (const row of rows) {
  await cache.del(row.key);
}
```

## **Explanation**

* `set(..., { tags })` writes tag rows into the `tags` store.
* `scan({ index:'tag', range:<tagName> })` iterates the tag index and loads values.

## **Gotchas + Best Practices**

> Warning
> Tag cleanup is **best-effort**. For example, `clear(prefix)` deletes `kv` records and meta rows, but it does not necessarily delete all tag rows for those keys (so tag rows can become orphaned). Periodic compaction (Recipe 8) keeps things tidy.

> Tip
> Use tags for **semantic grouping**, and prefixes for **structural grouping**. Tags are great for “invalidate everything related to user 42”, prefixes are great for “clear everything under `route:`”.

---

# **6. Recipe 4 — Prefix Namespaces + Scoped Clearing**

## **Scenario**

You want predictable key structure so you can clear “just the router cache” or “just resource cache”.

## **Code**

```js
import { idbPersistence, listIDBKeys } from "./storage.js";

const cache = idbPersistence({ dbName: "app-cache" });

function keyRoute(path)   { return `route:${path}`; }
function keyResource(id)  { return `res:${id}`; }

// Fill some data
await cache.set(keyRoute("/"), { html: "<main>Home</main>" });
await cache.set(keyRoute("/settings"), { html: "<main>Settings</main>" });
await cache.set(keyResource("avatar:42"), { url: "/img/42.png" });

// Clear only route cache
await cache.clear("route:");

// Verify
console.log(await cache.get(keyRoute("/"))); // → null
console.log(await cache.get(keyResource("avatar:42"))); // → still present

// Optional: list keys (maintenance helper)
const keys = await listIDBKeys("app-cache", { store: "kv", prefix: "res:" });
console.log(keys); // → ["res:avatar:42", ...]
```

## **Explanation**

* `clear(prefix)` uses an IndexedDB key range (`prefix .. prefix+"\uffff"`) to delete matching keys only.
* `listIDBKeys(dbName, { store, prefix })` is a “maintenance” helper that scans keys.

## **Gotchas + Best Practices**

> Note
> `listIDBKeys()` and other maintenance helpers assume a default store name (`kv`) unless you specify `opts.store`. If your driver uses a custom store name, always pass it explicitly.

> Tip
> Use a small number of high-level namespaces:

* `route:` (navigation/page cache)
* `api:` (API responses)
* `res:` (assets/resources)
* `ui:` (UI persistence)

---

# **7. Recipe 5 — Prefetch Bundles Using `mset()` + `mget()`**

## **Scenario**

Before a route transition, you want to prefetch multiple API endpoints and store them without blocking the UI.

## **Code**

```js
import { idbPersistence } from "./storage.js";

const cache = idbPersistence({
  dbName: "app-cache",
  scheduler: { mode: "idle", sliceMs: 10 },
});

async function prefetchUserBundle(userId) {
  const entries = [];

  // Fetch in parallel
  const [profile, prefs, feed] = await Promise.all([
    fetch(`/api/users/${userId}`).then(r => r.json()),
    fetch(`/api/users/${userId}/prefs`).then(r => r.json()),
    fetch(`/api/users/${userId}/feed`).then(r => r.json()),
  ]);

  // Write as a bulk set (driver slices internally)
  entries.push([`user:${userId}:profile`, profile, { ttl: 5 * 60_000, tags: [`user:${userId}`] }]);
  entries.push([`user:${userId}:prefs`,   prefs,   { ttl: 5 * 60_000, tags: [`user:${userId}`] }]);
  entries.push([`user:${userId}:feed`,    feed,    { ttl: 30_000,     tags: [`user:${userId}`] }]);

  await cache.mset(entries);
}

async function readUserBundle(userId) {
  const [profile, prefs, feed] = await cache.mget([
    `user:${userId}:profile`,
    `user:${userId}:prefs`,
    `user:${userId}:feed`,
  ]);
  return { profile, prefs, feed };
}
```

## **Explanation**

* `mset()` writes entries sequentially but **cooperatively**, yielding according to the scheduler policy.
* `mget()` reads keys cooperatively as well.

## **Gotchas + Best Practices**

> Tip
> Use `mset()` when you already have the values (prefetch pipeline), and `scan()` when you need to iterate unknown keys.

> Warning
> `mset()` internally calls `set()` per entry. If you want “all-or-nothing” semantics, IndexedDB can do that in a single transaction — but the public API here intentionally focuses on cooperative scheduling, not strict atomic bulk writes.

---

# **8. Recipe 6 — Streaming a Large Scan Without UI Jank**

## **Scenario**

You have many cached entries and want to render them in a debug panel without blocking the main thread.

## **Code**

```js
import { idbPersistence } from "./storage.js";

const cache = idbPersistence({
  dbName: "app-cache",
  scheduler: { mode: "raf", sliceMs: 8 },
});

const outputEl = document.querySelector("#cacheDump");

function appendRows(rows) {
  for (const { key, value } of rows) {
    const line = document.createElement("pre");
    line.textContent = `${key} = ${JSON.stringify(value)}`;
    outputEl.appendChild(line);
  }
}

await cache.scan({
  prefix: "api:",
  reverse: false,
  limit: 500, // safety cap
  onChunk(rows) {
    appendRows(rows); // incremental UI updates
  },
});
```

## **Explanation**

* `scan({ onChunk })` buffers rows internally and flushes periodically based on a time budget.
* After each flush, it yields using the configured scheduler (`microtask`/`raf`/`idle`).

## **Gotchas + Best Practices**

> Tip
> If your `onChunk` does heavy DOM work, keep the chunk handler fast:

* append to a `DocumentFragment`
* limit the number of rendered rows
* consider an “Export JSON” button (Recipe 10)

> Note
> `scan()` always loads and decodes values. If you only need keys, prefer `listIDBKeys()` for maintenance tasks.

---

# **9. Recipe 7 — Large Payload Safety: Chunking + Optional Compression**

## **Scenario**

You cache large responses (HTML blobs, big JSON datasets, etc.). You want to avoid single huge IDB records and reduce space.

## **Code**

```js
import { idbPersistence } from "./storage.js";

const cache = idbPersistence({
  dbName: "app-cache",
  payload: {
    // Split stored payload into chunks above this size (bytes)
    maxChunkBytes: 128 * 1024, // 128KB
    useCompression: true,      // 🧪 optional (depends on CompressionStream support)
    useEncryption: false,
  },
});

const huge = { items: Array.from({ length: 20_000 }, (_, i) => ({ i, t: `row-${i}` })) };

// If compression is enabled + supported and payload is > 64 bytes,
// you can request compression per write via meta.compress
await cache.set("big:items", huge, { compress: true, ttl: 2 * 60_000 });

const roundTrip = await cache.get("big:items");
console.log(roundTrip.items.length); // → 20000
```

## **Explanation**

* `payload.maxChunkBytes` controls when chunking happens.
* Compression is:

  * **per-write** (`meta.compress === true`)
  * and must also be enabled globally (`payload.useCompression === true`)
  * and depends on platform support (`CompressionStream` / `DecompressionStream`).

## **Gotchas + Best Practices**

> Note
> **Compression is optional by environment.** If the browser doesn’t support `CompressionStream`, the driver silently falls back to storing uncompressed bytes.

> Tip
> Chunking + compression is most valuable for:

* large static HTML snapshots
* large JSON lists
* pre-rendered route payloads (SDSPA page cache)

---

# **10. Recipe 8 — Quota Pressure: Measure + Compact + Retry Strategy**

## **Scenario**

You’re caching aggressively and hit quota errors. You want a predictable policy that keeps the cache healthy.

## **Code**

```js
import { idbPersistence, estimateIDBUsage, compactIDB, sweepExpired } from "./storage.js";

const cache = idbPersistence({
  dbName: "app-cache",
  payload: { maxChunkBytes: 256 * 1024, useCompression: true },
  onError(e) {
    console.warn("[cache error]", e?.name, e?.message);
  },
});

async function healthCheck() {
  const { usage, quota } = await estimateIDBUsage();
  console.log("usage/quota", usage, quota);

  // Proactive cleanup (best-effort)
  await sweepExpired("app-cache");
  await compactIDB("app-cache");
}

// Example: run on app startup, or after large writes
await healthCheck();
```

## **Explanation**

* `estimateIDBUsage()` uses `navigator.storage.estimate()` when available.
* `sweepExpired()` removes expired records from the default `"kv"` store (maintenance helper).
* `compactIDB()` prunes:

  * orphan chunks
  * stale tag rows without matching meta

## **Gotchas + Best Practices**

> Warning
> The driver’s internal `set()` already performs a **best-effort retry** on quota errors: it runs a progressive compaction and retries the write once. Your app should still:

* set realistic TTLs
* avoid storing unbounded data
* regularly compact if you use tags + prefix clears heavily

> Tip
> Use a “two tier” strategy:

1. store short-lived items in IDB (fast repeat navigation)
2. keep long-lived items on the server (authoritative storage)

---

# **11. Recipe 9 — Cross‑Tab Cache Coherence**

## **Scenario**

You want other tabs to react when this tab updates the cache (e.g., logout in one tab invalidates session cache in another).

## **Code (Recommended: direct `BroadcastChannel`)**

```js
import { idbPersistence } from "./storage.js";

const DB = "app-cache";
const cache = idbPersistence({ dbName: DB, channel: "rnr-idb" });

// Listen
const bc = new BroadcastChannel("rnr-idb");
bc.addEventListener("message", (ev) => {
  const msg = ev.data;
  if (!msg || msg.db !== DB) return;

  if (msg.type === "set")   console.log("key updated", msg.key);
  if (msg.type === "del")   console.log("key deleted", msg.key);
  if (msg.type === "clear") console.log("cache cleared", msg.prefix || "(all)");
  if (msg.type === "sweep") console.log("expired removed", msg.removed);
});

// Emit happens automatically inside driver on set/del/clear/sweep
await cache.set("session:user", { id: 42 }, { ttl: 60_000 });
```

## **Code (Wrapper: `onIDBBroadcast()` — best-effort)**

```js
import { onIDBBroadcast } from "./storage.js";

const unsubscribe = onIDBBroadcast("app-cache", (msgOrEvent) => {
  // ⚠️ depending on environment, you may need msgOrEvent.data
  console.log("broadcast", msgOrEvent);
});

// later
unsubscribe();
```

## **Explanation**

* The driver posts messages shaped like:

  * `{ db: <dbName>, t: <timestamp>, type: 'set'|'del'|'clear'|'sweep', ... }`
* Direct `BroadcastChannel` handling is the most explicit and reliable approach.

## **Gotchas + Best Practices**

> Warning
> `onIDBBroadcast()` is explicitly “best-effort”. Depending on the runtime, the `"message"` event provides a `MessageEvent` where the payload is in `event.data`. If your handler isn’t firing, subscribe directly (recommended approach above).

> Tip
> Use cross-tab signals for:

* auth/session invalidation
* feature flag refresh
* “data changed” triggers for critical UI state

---

# **12. Recipe 10 — Snapshot Export/Import for Debugging + Migration**

## **Scenario**

You want to inspect cache contents, export them for diagnostics, or import them during development.

## **Code**

```js
import { exportIDBSnapshot, importIDBSnapshot } from "./storage.js";

// Export (JSON string)
const json = await exportIDBSnapshot("app-cache", {
  prefix: "api:",
  limitBytes: 200_000, // cap export size
});

console.log(json); // [{"key":"api:/x","value":...}, ...]

// Import (writes via idbPersistence().mset)
await importIDBSnapshot("app-cache", json);
```

## **Explanation**

* Export returns a JSON array of `{ key, value }`.
* Import replays entries into the DB using `mset()`.

## **Gotchas + Best Practices**

> Warning
> Export is **best-effort decoding**. It tries a fast JSON decode first; if stored payloads are compressed/encrypted, it attempts a deeper decode path. In this file version, that deeper decode references an internal decode helper, so compressed/encrypted payloads may export as `null` values rather than throwing. Treat exports as a debugging aid, not a guaranteed backup format.

> Tip
> Keep snapshots small:

* use `prefix`
* use `limitBytes`
* store only what you can re-fetch or re-derive

---

# **13. Recipe 11 — SSR / No‑IDB Environments**

## **Scenario**

Your code runs in SSR, WebViews, privacy modes, or restricted contexts where IndexedDB is missing.

You still want the same driver interface, but backed by memory.

## **Code**

```js
import { idbPersistence } from "./storage.js";

const cache = idbPersistence({ dbName: "app-cache" });

console.log(cache.available()); // → true if IndexedDB exists, else false

await cache.set("x", 123, { ttl: 1000 });
console.log(await cache.get("x")); // → 123

// Works even without IndexedDB:
// - uses an in-memory Map
// - TTL enforced
// - prefix clear works
```

## **Also: Legacy Minimal Driver (Back‑Compat)**

If you have older code that expects `{ save, load }`:

```js
import createIDBDriver from "./storage.js"; // default export

const legacy = createIDBDriver({ dbName: "rnr-cache", storeName: "reactiveMap" });

await legacy.save("snapshot", { any: "thing" });
const snap = await legacy.load("snapshot");
console.log(snap);
```

## **Gotchas + Best Practices**

> Tip
> Always design cache usage to tolerate “no persistence”. The correct fallback behavior is:

* “cache miss” → re-fetch / recompute

> Note
> The memory fallback supports the same method names as `idbPersistence()`, but it is intentionally simpler (for example, advanced scanning by tag index is not the focus in the in-memory path).

---

# **14. Summary**

In production, the most robust way to use this module is:

* **Structured keys** (`prefix:` + stable identifiers)
* **TTL everywhere** (avoid unbounded growth)
* **Tags for semantic invalidation** (user/session groupings)
* **Bulk APIs for prefetch** (`mset`, `mget`)
* **Streaming scans** for debug/maintenance (`scan({ onChunk })`)
* **Quota awareness** (`estimateIDBUsage`, periodic `compactIDB`)
* **Cross-tab signals** via explicit `BroadcastChannel` listeners

---

*Source module:* `resources/assets/js/reactive/libs/storage.js` 

---

Reply: **“Begin Chapter 8”** to continue.

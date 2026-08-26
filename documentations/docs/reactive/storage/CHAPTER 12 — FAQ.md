# **RawNode Reactive — `storage.js` Documentation**

## **CHAPTER 12 — FAQ**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **12.1. What is this module’s “recommended” driver: `createIDBDriver()` or `idbPersistence()`?**

Use **`idbPersistence()`** for anything new.

* **`createIDBDriver()`** is the *legacy* minimal adapter:

  * Only supports **`save(key, value)`** and **`load(key)`**
  * Designed for older code that stores a single snapshot in one store
  * Remains the **default export** for backward compatibility

* **`idbPersistence()`** is the feature-complete persistence driver:

  * `get / set / has / del / clear / scan / sweep`
  * TTL, tags, chunking, compression/encryption (best-effort), cross-tab broadcast
  * Cooperative scheduling for large operations

**Rule of thumb:**
If you’re writing **a cache**, **resource persistence**, **offline snapshots**, or anything that will grow beyond a single key/value snapshot → **use `idbPersistence()`**.

```js
// Legacy (default export) — back-compat
import createIDBDriver from "./storage.js";

(async () => {
  const legacy = createIDBDriver({ dbName: "rnr-cache", storeName: "reactiveMap" });
  await legacy.save("app:snapshot", { hello: "world" });

  const snapshot = await legacy.load("app:snapshot");
  console.log(snapshot); // → { hello: "world" }
})();
```

```js
// New driver — recommended
import { idbPersistence } from "./storage.js";

(async () => {
  const store = idbPersistence();

  await store.set("user:1", { name: "Ada" }, { ttl: 60_000, tags: ["user"] });
  console.log(await store.get("user:1")); // → { name: "Ada" }
})();
```

---

# **12.2. Does this work in SSR / Node / non-browser environments?**

Yes — but in a “safe fallback” mode.

* If **IndexedDB is not available**, both drivers activate **in-memory** storage and warn once:

  * `createIDBDriver()` returns a `Map`-backed stub with `save/load`.
  * `idbPersistence()` returns a `Map`-backed driver implementing the full method set.

**Important consequence:**
The memory fallback is **not persistent**. It resets on refresh and does not sync across tabs.

> Note
> In-memory fallback is a *stability feature*, not a persistence strategy. In SSR, treat it as “disabled persistence”.

---

# **12.3. What unit is `ttl`, and is there a maximum TTL?**

`ttl` is in **milliseconds**.

```js
await store.set("k", "v", { ttl: 5_000 }); // expires ~5 seconds from now
```

**Gotcha (important):** the code coerces TTL using bitwise operations (`ttl | 0`), which means the TTL is effectively limited to a **32-bit signed integer range**.

Practical advice:

* Keep TTL **below ~2.1 billion ms** (≈ 24.8 days).
* If you need “months”, use:

  * a shorter TTL + refresh strategy, or
  * store your own expiration timestamp in the value, and handle it at app level.

---

# **12.4. Is TTL a hard delete or a “soft” expiration?**

It’s **soft** by default:

* **`get(key)`**

  * Returns `null` if expired
  * Schedules deletion in the background (best effort)

* **`scan()`**

  * Filters expired records out and may delete them during scanning (best effort)

* **`sweep(now?)`**

  * Actively deletes expired entries (from the main store)

So TTL behaves like:

* **Lazy eviction on read**
* **Optional active eviction via sweeping**

```js
import { idbPersistence } from "./storage.js";

(async () => {
  const store = idbPersistence();

  await store.set("session", { token: "abc" }, { ttl: 1000 });

  await new Promise(r => setTimeout(r, 1100));
  console.log(await store.get("session")); // → null (soft-expired)

  // Optional: actively clean up old keys
  const removed = await store.sweep();
  console.log({ removed });
})();
```

---

# **12.5. Does `has(key)` respect TTL?**

No — `has(key)` checks whether a key exists in the store, but does **not** perform TTL evaluation.

So an expired record may still produce:

* `await has(key) === true`
* `await get(key) === null`

If you need “TTL-aware existence”, do:

```js
const existsAndNotExpired = (await store.get(key)) != null;
```

---

# **12.6. Can I enable compression per entry?**

Compression is **opt-in per write**, but only works if enabled at the driver level and supported by the platform.

To compress an entry:

1. Enable compression globally:

```js
const store = idbPersistence({
  payload: { useCompression: true }
});
```

2. Request compression for a specific write:

```js
await store.set("big", hugeObject, { compress: true });
```

Behavior details:

* Uses `CompressionStream("gzip")` when available
* Only attempts compression when the encoded payload is “worth it” (the implementation has a small-size threshold)
* Compression is **best-effort**: if it fails, the driver silently stores uncompressed data

> Tip
> Compression shines for large JSON payloads (hydration state, cached API responses, etc.). For tiny objects, it’s wasted work.

---

# **12.7. Can I enable encryption per entry?**

No — encryption is configured at the **driver level**, not per-write.

To enable encryption:

* Set `payload.useEncryption: true`
* Provide either:

  * `crypto.key` (a `CryptoKey`), or
  * `crypto.deriveKey` (async function returning a `CryptoKey`)

```js
import { idbPersistence } from "./storage.js";

(async () => {
  const key = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );

  const store = idbPersistence({
    payload: { useEncryption: true },
    crypto: { key }
  });

  await store.set("secret", { msg: "hi" });
  console.log(await store.get("secret")); // → { msg: "hi" }
})();
```

**Important gotcha:**
If you rely on `crypto.deriveKey(passphrase)`, the current implementation calls it with an **empty string** (`""`). That means you should typically **close over** your passphrase (or ignore the parameter) inside `deriveKey`.

> Warning
> Encryption is “best-effort”: failures during encrypt/decrypt are caught and typically result in `null` reads rather than thrown errors. Plan for `get()` returning `null` if crypto configuration changes.

---

# **12.8. What happens if data is corrupted or the checksum fails?**

The driver attaches a small checksum to encoded payloads and verifies it on decode.

* If checksum verification fails:

  * decode throws internally
  * public reads resolve to `null`
  * `onError` is called (defaults to `console.warn`)

This is intentional: corruption should not crash the app. It should behave like a cache miss.

---

# **12.9. How do tags work, and how do I query by tag?**

Tags are written via:

```js
await store.set("post:1", { title: "Hello" }, { tags: ["posts", "content"] });
```

Internally:

* Tags are stored in both:

  * a `meta` store (per key), and
  * a `tags` store (tag → key rows)

To scan by tag:

```js
await store.scan({
  index: "tag",
  range: "posts",
  limit: 100,
  onChunk(rows) {
    console.log(rows); // [{ key, value }, ...]
  }
});
```

> Note
> `scan()` is **streaming**: it does not return an array. You receive batches through `onChunk()`.

---

# **12.10. Why do I see “orphan” tag rows sometimes?**

Because not all delete paths fully clean tag rows.

* `del(key)` tries to clean tag rows using the key’s stored tag list.
* `clear(prefix)` deletes matching keys and meta rows, but **does not reliably delete tag rows** for those keys.

This is by design (“best effort”) for performance and simplicity.

Fix options:

* If you frequently use prefix clears, periodically run compaction (see next question).
* Or tag cleanup can be handled at a higher layer if you need strict invariants.

---

# **12.11. How do I compact / clean up orphan chunks and stale tags?**

You have two levels of cleanup:

### A) Automatic “quota recovery” compaction (built-in)

When a write hits quota errors, `set()` will:

1. sweep expired keys
2. prune tag rows with missing meta
3. prune orphan chunks
4. retry the write once

This is automatic.

### B) Manual compaction helper

```js
import { compactIDB } from "./storage.js";

(async () => {
  const { freed } = await compactIDB("rawnode-reactive-cache");
  console.log("freed bytes:", freed);
})();
```

> Warning
> The standalone maintenance helpers (`compactIDB`, `sweepExpired`, `exportIDBSnapshot`) assume default store naming (notably `"kv"`). If you configured a different main store name in `idbPersistence({ store: "..." })`, these helpers may not reflect your custom schema.

---

# **12.12. How does chunking work, and when should I care?**

Chunking activates when your encoded payload exceeds `payload.maxChunkBytes` (default is large — hundreds of KB).

* Small values are stored inline in the main store.
* Large values are split into chunks stored in `"chunks"`.
* The main record stores a `chunks: [ck1, ck2, ...]` list.

Why it matters:

* Large payloads can exceed IndexedDB limits or become slow to store/read.
* Chunking helps reduce single-record pressure.
* Reading chunked values requires reassembling into a contiguous `Uint8Array` (so very large payloads still cost memory when read).

Recommended:

* Keep cached values reasonably sized.
* If you regularly store megabytes of data, design a higher-level structure (multiple keys) rather than a single huge value.

---

# **12.13. How do I listen for changes from other tabs?**

There are two pieces:

### Emission (inside `idbPersistence()`)

The driver emits broadcasts on:

* `set`
* `del`
* `clear`
* `sweep`

### Subscription (free helper)

```js
import { onIDBBroadcast } from "./storage.js";

const off = onIDBBroadcast("rawnode-reactive-cache", (msg) => {
  console.log("broadcast:", msg);
});

// later
off();
```

> Warning
> The subscription helper listens on the **fixed** channel name `"rnr-idb"`. If you configured `idbPersistence({ channel: "custom" })`, you must subscribe to that channel yourself (using `BroadcastChannel`) to receive messages.

---

# **12.14. Why doesn’t `withTxn()` return my function’s value?**

In this implementation, the transaction wrapper resolves when the transaction completes, and it **does not forward** the return value of your callback.

That means this **won’t work**:

```js
const result = await store.withTxn((tx) => 123);
console.log(result); // undefined (by current behavior)
```

If you need data out:

* store it in an outer variable, or
* create a `Promise` you resolve yourself from request callbacks.

> ⚠️ Needs verification (practical caution)
> IndexedDB transactions can become inactive if you `await` across task boundaries. Since this module supports `'raf'` and `'idle'` scheduling modes, keep transaction-heavy work on the default `'microtask'` mode unless you’ve tested your usage carefully.

---

# **12.15. Why does `scan()` not return an array?**

Because `scan()` is designed for **non-blocking iteration** over potentially large stores.

Instead of returning all results (which can blow up memory), it:

* buffers small batches internally
* flushes those batches via `onChunk(rows)`
* yields between batches according to scheduler policy

If you truly want an array, you can collect:

```js
const all = [];

await store.scan({
  prefix: "user:",
  onChunk(rows) {
    all.push(...rows);
  }
});

console.log(all.length);
```

---

# **12.16. Are `mset()` and `mget()` atomic?**

No.

* `mget(keys)` is essentially a scheduled loop calling `get()` for each key.
* `mset(entries)` loops and calls `set()` per entry.

That means:

* Each entry is stored in its **own** transaction (because `set()` opens a transaction per call).
* If you need true atomic multi-key behavior, you’d need a dedicated method that does a single transaction across multiple writes (not provided here).

---

# **12.17. Quick “what should I do?” checklist**

* **Need legacy snapshot persistence only?** → `createIDBDriver()`
* **Need modern cache semantics (TTL/tags/chunking/etc.)?** → `idbPersistence()`
* **Seeing old values disappear?** → check TTL and checksum/decrypt config
* **Prefix clear + tags used heavily?** → run `compactIDB()` periodically
* **Custom store name?** → avoid maintenance helpers that hardcode `"kv"`

---

# **12.18. Chapter summary**

This storage module is designed to be:

* **Back-compatible** (legacy default export remains)
* **Resilient** (SSR/memory fallback, cache-miss semantics on corruption)
* **Non-blocking** (time slicing + cooperative scanning)
* **Practical** (quota compaction + cross-tab broadcast)

If you want a “recommended operational preset” for production apps (compression/encryption/scheduler), see **Chapter 6**. If you want common integration patterns (hydration snapshots, route-level caching, resource persistence), see **Chapter 7**.

---

Reply: **“Begin Chapter 13”** to continue.

# **RawNode Reactive — storage.js Documentation**

## **CHAPTER 5 — API Reference: Scheduler + Legacy Driver (Back-Compat)**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Chapter Purpose**

This chapter begins the **exhaustive API reference** for `resources/assets/js/reactive/libs/storage.js` (“Rawnode Reactive Storage”). The module is explicitly designed as:

* A **back-compatible IndexedDB adapter** (legacy path)
* A **new, feature-rich IndexedDB persistence driver**
* **Build‑free, zero‑dependency**, ESM-first code intended to run directly in modern browsers.

In this chapter, we document two foundational surfaces:

1. **The module scheduler** (`configureIDBScheduler`) — the cooperative scheduling policy that higher-level operations use to avoid blocking.
2. **The legacy back-compat driver** (`createIDBDriver`, also the **default export**) — a minimal `save/load` IndexedDB wrapper kept for older code paths.

> Note: Everything in this chapter is **✅ Confirmed** from the real source code.
> Source: `resources/assets/js/reactive/libs/storage.js` 

---

# **2. Top-Level Exports Index**

This chapter focuses on the scheduler + legacy driver, but it helps to see how they fit into the full file’s API surface.

| Export                                      | Type     | Purpose                                                        | Stable?                                   |
| ------------------------------------------- | -------- | -------------------------------------------------------------- | ----------------------------------------- |
| `configureIDBScheduler(policy?)`            | Function | Sets **module-global** cooperative scheduling defaults         | ✅ Stable                                  |
| `createIDBDriver(cfg?)`                     | Function | **Legacy** minimal `save/load` IDB driver                      | ⚠️ Legacy (kept for back-compat)          |
| `default`                                   | Function | Alias of `createIDBDriver` for legacy imports                  | ⚠️ Legacy                                 |
| `idbPersistence(opts?)`                     | Function | Feature-complete persistence driver (chunking/TTL/tags/etc.)   | ✅ Stable                                  |
| `estimateIDBUsage()`                        | Function | Best-effort origin quota usage estimate                        | ✅ Stable                                  |
| `compactIDB(dbName?, opts?)`                | Function | Best-effort compaction (orphan chunks / stale tags)            | 🧪 Operational utility                    |
| `sweepExpired(dbName?, opts?)`              | Function | Best-effort expired record removal (by TTL index when present) | ✅ Stable                                  |
| `listIDBKeys(dbName?, opts?)`               | Function | Lists keys by store/prefix/limit                               | ✅ Stable                                  |
| `exportIDBSnapshot(dbName?, opts?)`         | Function | Exports decoded snapshot JSON (budgeted)                       | 🧪 Operational utility                    |
| `importIDBSnapshot(dbName, payload, opts?)` | Function | Imports a snapshot into `idbPersistence()`                     | 🧪 Operational utility                    |
| `onIDBBroadcast(dbName, handler)`           | Function | Cross-tab broadcast subscription (best-effort)                 | 🧪 Optional (depends on BroadcastChannel) |
| `__test`                                    | Const    | Test-only utilities (`{ adler32 }`)                            | 🔒 Private (tests only)                   |

> Tip: If you are building new features, prefer `idbPersistence()` over the legacy driver. The legacy driver exists to keep older integrations working and intentionally does **not** implement TTL, chunking, tags, compression, or encryption.

---

# **3. Scheduler Control: `configureIDBScheduler(policy)`**

## **3.1 What it does**

`storage.js` includes a small cooperative scheduler that allows operations to run in **time slices**, yielding between slices to avoid UI jank (e.g., when writing many chunks, scanning many keys, or handling bulk operations). The scheduler is **module-local** (it does not intentionally set global state outside this file) and has two parameters:

* `mode`: how to yield (`microtask`, `raf`, or `idle`)
* `sliceMs`: maximum time budget per slice, in milliseconds.

## **3.2 Signature**

```js
configureIDBScheduler(policy?: { mode?: 'microtask'|'raf'|'idle', sliceMs?: number }): void
```

✅ Confirmed

## **3.3 Policy options**

| Option    | Type                             |       Default | Meaning                       | Notes                                 |    |
| --------- | -------------------------------- | ------------: | ----------------------------- | ------------------------------------- | -- |
| `mode`    | `'microtask' \| 'raf' \| 'idle'` | `'microtask'` | Yield strategy between slices | Invalid values are ignored (no throw) |    |
| `sliceMs` | `number`                         |           `7` | Time budget per slice         | Must be `> 0`; coerced to int via `   | 0` |

## **3.4 Yield modes (exact behavior)**

### **`mode: "microtask"` (default)**

* Between slices, yielding uses `Promise.resolve()` (i.e., microtask resolution).
* This is the lowest overhead yield, but it does **not** guarantee a paint opportunity.

### **`mode: "raf"`**

* Between slices, yielding uses `requestAnimationFrame` when available.
* Prefer this for UI-heavy apps when you want to interleave storage work with rendering.

### **`mode: "idle"`**

* Between slices, yielding uses `requestIdleCallback` when available, with a bounded timeout:

  * `timeout = clamp(__SCHED.sliceMs, 4..50)`
* Prefer this for “do this when the browser is idle” work, especially bulk maintenance.

> Warning: The `idle` timeout is computed from the **module-global** `__SCHED.sliceMs`, not from a per-call policy object. In practice, keep `configureIDBScheduler({ sliceMs: ... })` aligned with your intended idle timeout behavior.

## **3.5 Important lifecycle rule: when to call it**

`idbPersistence()` snapshots module defaults into its own config unless you override scheduler options explicitly. In other words:

* Calling `configureIDBScheduler()` **before** creating a driver changes the defaults that `idbPersistence()` copies into its `cfg.scheduler`.
* Calling it **after** you’ve created a driver does **not** retroactively change that driver’s internal `POLICY` object (because it’s computed from `cfg.scheduler`).

✅ Confirmed

---

## **3.6 Examples**

### **Example 1 — Prefer smooth UI: yield on animation frames**

```js
import { configureIDBScheduler } from "./storage.js";

// Keep storage work cooperative with rendering
configureIDBScheduler({ mode: "raf", sliceMs: 6 });
```

✅ Confirmed scheduler options and accepted mode values

### **Example 2 — Background maintenance: idle slices**

```js
import { configureIDBScheduler } from "./storage.js";

// Let the browser breathe; do small slices opportunistically
configureIDBScheduler({ mode: "idle", sliceMs: 12 });
```

✅ Confirmed modes and sliceMs handling

### **Example 3 — Safe coercion behavior (`sliceMs | 0`)**

```js
import { configureIDBScheduler } from "./storage.js";

// Coerces to int (bitwise-or), must be > 0
configureIDBScheduler({ sliceMs: 7.9 }); // becomes 7 internally
```

✅ Confirmed integer coercion and constraints

---

## **3.7 Edge cases & gotchas**

* `configureIDBScheduler(null)` is a no-op (it returns early) — no throw.
* Invalid `mode` strings are ignored silently (no throw).
* If `requestAnimationFrame` / `requestIdleCallback` are unavailable, yielding falls back to `Promise.resolve()` behavior.
* The slice-loop uses a monotonic clock when available (`performance.now`) and falls back to `Date.now`.

---

# **4. Legacy Back-Compat Driver: `createIDBDriver(cfg?)`**

## **4.1 What it is (and isn’t)**

`createIDBDriver()` is a **legacy minimal** IndexedDB driver kept specifically for older code that expects:

* A single object store
* A simple `{ save, load }` API
* One record per key (no chunking)
* No metadata (no TTL, tags, compression, encryption, broadcasting)

✅ Confirmed by inline docs and implementation

> Tip: Use this only when you need backward compatibility. For modern persistence, use `idbPersistence()` (documented in a later chapter).

---

## **4.2 Signature**

```js
createIDBDriver(cfg?: { dbName?: string, storeName?: string })
  → { save(key: string, value: any): Promise<boolean>,
      load(key: string): Promise<any | null> }
```

✅ Confirmed

---

## **4.3 Configuration options**

| Option      | Type     |         Default | Meaning                 | Notes                             |
| ----------- | -------- | --------------: | ----------------------- | --------------------------------- |
| `dbName`    | `string` |   `"rnr-cache"` | IndexedDB database name | Opened at version `1` always      |
| `storeName` | `string` | `"reactiveMap"` | Object store name       | Created if missing during upgrade |

✅ Confirmed

---

## **4.4 Runtime behavior**

### **4.4.1 Browser path (IndexedDB available)**

When `indexedDB` exists, `createIDBDriver()`:

1. Opens `indexedDB.open(dbName, 1)` (version is always **1**)
2. In `onupgradeneeded`, ensures the store exists (`createObjectStore(storeName)`)
3. Caches the opened `db` connection in a closure for reuse
4. Closes and resets cached connection on `db.onversionchange`

✅ Confirmed

### **4.4.2 SSR / no-IDB path (in-memory stub)**

When IndexedDB is not available:

* Logs a warning **once** (best-effort) and returns an in-memory `Map`-backed stub with the same API shape.
* This stub **does not persist** across reloads and is instance-local.

✅ Confirmed

> Warning: The memory stub is not shared across processes/requests in SSR. Treat it as “temporary runtime cache only”.

---

## **4.5 API Reference: returned driver methods**

### **4.5.1 `driver.save(key, value)`**

**Signature**

```js
save(key: string, value: any) → Promise<boolean>
```

**Behavior**

* Opens DB (cached) and runs a `readwrite` transaction.
* Writes via `objectStore(storeName).put(value, key)`.
* Resolves `true` on `tx.oncomplete`.
* Rejects on `tx.onerror` (rejects with `tx.error`).

✅ Confirmed

**Side effects**

* Writes/updates the record under `key` in the store.
* May trigger disk quota enforcement / IndexedDB errors (rejection).

**Throws/errors**

* In the IndexedDB path: promise rejection may occur due to open errors or transaction errors (no internal catch).
* In the in-memory stub: never rejects; always resolves `true`.

---

### **4.5.2 `driver.load(key)`**

**Signature**

```js
load(key: string) → Promise<any | null>
```

**Behavior**

* Opens DB (cached) and runs a `readonly` transaction.
* Reads via `objectStore(storeName).get(key)`.
* Resolves to `req.result || null` (so missing keys become `null`).
* Rejects on transaction or request errors.

✅ Confirmed

**Side effects**

* None (read-only), except normal IDB resource usage.

**Throws/errors**

* In the IndexedDB path: may reject on open/txn/request failures.
* In the in-memory stub: never rejects; returns stored value or `null`.

---

## **4.6 Examples**

### **Example 1 — Using the named export (explicit legacy usage)**

```js
import { createIDBDriver } from "./storage.js";

const driver = createIDBDriver({
  dbName: "rnr-cache",
  storeName: "reactiveMap",
});

await driver.save("app:snapshot", { user: { id: 123 } });

const snap = await driver.load("app:snapshot");
console.log(snap); // { user: { id: 123 } } (or null if missing)
```

✅ Confirmed defaults and method names

### **Example 2 — Robust error handling (browser quota / tx failures)**

```js
import { createIDBDriver } from "./storage.js";

const driver = createIDBDriver({ dbName: "my-db", storeName: "kv" });

try {
  await driver.save("k", { large: "payload" });
} catch (err) {
  // IndexedDB failures reject; memory stub does not.
  console.warn("IDB save failed:", err?.name || err);
}

let value = null;
try {
  value = await driver.load("k");
} catch (err) {
  console.warn("IDB load failed:", err?.name || err);
}
```

✅ Confirmed save/load rejection paths in IndexedDB mode

---

## **4.7 Edge cases & gotchas**

* **Fixed schema version (`1`)**: this legacy driver always opens DB version `1` — it is not intended for evolving schemas.
* **Store creation is minimal**: it creates the object store with no keyPath, and uses `put(value, key)`.
* **Key types**: docs annotate `key: string`, but the implementation passes your `key` directly to `put/get`. For maximum portability, use strings consistently.
* **One warning only**: the “IDB not available” warning is guarded so it prints once per module instance.

---

# **5. Default Export (Legacy Compatibility)**

The module keeps a **default export** for older import styles:

```js
import createIDBDriver from "./storage.js";
```

This default export is exactly `createIDBDriver`.

> Note: This is explicitly called out in the source as “Keep default export for legacy imports.”

---

# **6. Summary**

You now have two “foundation pieces” that the rest of this module builds upon:

* `configureIDBScheduler()` — sets the **module-global** cooperative scheduling defaults (`mode`, `sliceMs`) used by sliced loops.
* `createIDBDriver()` (and `default`) — a **minimal, back-compatible** `{ save, load }` IndexedDB wrapper with an SSR-safe in-memory fallback.

In the next chapter, we’ll move into the **modern driver**: `idbPersistence(opts)` and its complete feature set (schema management, TTL, tags, chunking, compression/encryption hooks, broadcast, bulk operations).

---

Reply: **“Begin Chapter 6”** to continue.

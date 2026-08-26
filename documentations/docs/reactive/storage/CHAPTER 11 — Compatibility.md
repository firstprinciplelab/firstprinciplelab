# **RawNode Reactive — `resources/assets/js/reactive/libs/storage.js` Documentation**

## **CHAPTER 11 — Compatibility**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Compatibility Goals (What This Module Guarantees)**

`storage.js` is designed to be **browser-first**, **build-free**, and **resilient across runtime environments** by aggressively feature-detecting capabilities at runtime and providing a **memory fallback** when IndexedDB is unavailable. 

In practical terms, this module aims to:

* ✅ **Work in modern browsers** (ES2020+), using IndexedDB when available.
* ✅ **Fail safely in SSR / Node-like contexts** by switching to an in-memory persistence driver (no crashes).
* ✅ **Degrade gracefully** when optional APIs (BroadcastChannel, WebCrypto, CompressionStream, idle callbacks) do not exist.
* ✅ **Avoid leaking globals** (it uses `globalThis/window/self` shims internally). 

> Note
> The file header comment mentions a “tiny UMD footer”, but the provided source file ends after `export const __test = { adler32 }` and does **not** include a UMD/global wrapper. Treat this module as **ESM-only** (plus legacy `default export`) unless your build pipeline adds its own wrapper. 

---

# **2. Minimum JavaScript Runtime Requirements**

## **2.1 Language Level**

This module declares `/* eslint-env browser, es2020 */` and uses modern syntax such as:

* optional chaining: `e?.name`, `e.message?.includes(...)`
* async/await
* `globalThis` fallback logic
* typed arrays (`Uint8Array`)

✅ Confirmed by source. 

**Implication:** you should run it in an **ES2020+** environment (modern evergreen browsers, or SSR toolchains that transpile appropriately).

---

# **3. Platform Capability Matrix (Feature Detection + Fallbacks)**

The module uses feature flags to decide what to enable:

* `HAS_IDB` (IndexedDB)
* `HAS_BC` (BroadcastChannel)
* `HAS_RAF` (requestAnimationFrame)
* `HAS_RIC` (requestIdleCallback)
* `HAS_CRYPTO` (WebCrypto `crypto.subtle`)
* `HAS_COMPRESSION` (CompressionStream / DecompressionStream)
* `TextEncoder/TextDecoder` availability
* `navigator.storage.estimate` availability (usage/quota estimation)

✅ Confirmed by source. 

## **3.1 Compatibility Table**

| Capability                                  | Used By                                                                         |                                 Required? | Fallback Behavior                      | Notes                                                                                            |
| ------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------: | -------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `indexedDB`                                 | `createIDBDriver()`, `idbPersistence()`, maintenance helpers                    |                              **Optional** | If missing: memory driver/stub is used | Memory fallback emits a one-time console warning.                                                |
| `IDBKeyRange`                               | prefix scans (`clear(prefix)`, snapshot export cursor bounds, ttl sweep bounds) | **Effectively required when IDB is used** | No explicit polyfill                   | If IDB exists but `IDBKeyRange` is missing/broken, range-based methods may throw.                |
| `BroadcastChannel`                          | cross-tab change notifications                                                  |                                  Optional | No broadcast                           | `idbPersistence()` uses `cfg.channel`; `onIDBBroadcast()` listens on `"rnr-idb"` only.           |
| `requestAnimationFrame`                     | scheduler mode `"raf"`                                                          |                                  Optional | falls back to microtask yield          | If `"raf"` mode is selected but RAF is missing, `_yieldOnce()` becomes a no-op yield (Promise).  |
| `requestIdleCallback`                       | scheduler mode `"idle"`                                                         |                                  Optional | falls back to microtask yield          | If `"idle"` is chosen but RIC is missing, `_yieldOnce()` becomes Promise-resolve.                |
| `performance.now()`                         | slicing budget clock                                                            |                                  Optional | uses `Date.now()`                      | Affects slice accuracy only.                                                                     |
| `TextEncoder/TextDecoder`                   | byte encoding/decoding                                                          |                                  Optional | uses charCodeAt/fromCharCode           | **Important Unicode caveat** (see §3.2).                                                         |
| `CompressionStream` / `DecompressionStream` | gzip compression                                                                |                                  Optional | stores uncompressed                    | Compression is best-effort; errors are swallowed.                                                |
| `crypto.subtle`                             | AES-GCM encryption                                                              |                                  Optional | stores unencrypted                     | Encryption is best-effort; errors are swallowed.                                                 |
| `btoa/atob`                                 | base64 for encryption IV                                                        |                                  Optional | uses `Buffer` if available             | If neither exists, base64 can fail (returns empty string/empty array).                           |
| `Buffer` (Node)                             | base64 fallback                                                                 |                                  Optional | returns empty base64 on failure        | Mostly relevant in non-browser environments.                                                     |
| `navigator.storage.estimate()`              | `estimateIDBUsage()`                                                            |                                  Optional | returns `{usage:0, quota:undefined}`   | Safe in SSR via try/catch.                                                                       |

---

## **3.2 Unicode Safety: TextEncoder/TextDecoder vs Fallback**

If `TextEncoder/TextDecoder` exist, serialization uses real UTF-8 bytes.

If not, `_strToU8` falls back to:

```js
new Uint8Array(Array.from(String(s)).map(c => c.charCodeAt(0)))
```

…and `_u8ToStr` falls back to:

```js
String.fromCharCode.apply(null, Array.from(u))
```

✅ Confirmed by source.

> Warning
> The fallback encoding is **not equivalent to UTF-8** and can corrupt non-ASCII data.
> If you rely on international text, emojis, or arbitrary Unicode in stored values, prefer environments with `TextEncoder/TextDecoder` support.

---

# **4. Environment Compatibility Modes**

## **4.1 Browser (Main Thread)**

✅ Confirmed:

* IndexedDB path is enabled when `HAS_IDB` is true. 
* Cooperative slicing uses `microtask` by default and can yield to RAF/idle callbacks when present. 
* Broadcast events emit best-effort messages when BroadcastChannel exists. 

**Expected:** Full feature set is available in most modern browsers, with optional compression/encryption depending on API support. 

---

## **4.2 Web Workers / Service Workers**

This module does not assume DOM APIs, and uses `globalThis/window/self` selection for scheduling shims. 

In workers:

* `requestAnimationFrame` is typically absent → `"raf"` mode effectively behaves like `"microtask"` (yield becomes `Promise.resolve()`).
* `requestIdleCallback` is typically absent → `"idle"` mode also collapses to `"microtask"`.
* IndexedDB is often available (depends on worker type and browser), so `idbPersistence()` can still function.

✅ Confirmed behavior for yield fallback: 

---

## **4.3 SSR / Node-like Environments**

### **`idbPersistence()` behavior

If IndexedDB is unavailable, `idbPersistence()` returns an **in-memory driver**:

* `available()` returns `false`
* data is stored in `Map()` only (process-local, non-persistent)
* TTL is enforced in-memory
* tags are tracked in-memory
* operations remain async (Promise-based)

✅ Confirmed by source.

The memory driver emits a one-time warning:

* `"[idb] IndexedDB not available – memory driver is active"`

✅ Confirmed by source. 

### **Legacy `createIDBDriver()` behavior**

If IndexedDB is unavailable, `createIDBDriver()` returns a smaller **in-memory stub** with only:

* `save(key, value) → Promise<boolean>`
* `load(key) → Promise<any|null>`

✅ Confirmed by source. 

---

## **4.4 “Available” vs “Actually Usable”**

`driver.available()` is a **capability check**, not a guarantee that opening the DB will succeed in the current context. ✅ Confirmed (`available()` returns `HAS_IDB`).

> Tip
> Some environments expose `indexedDB` but still fail to open it (permissions, privacy mode, storage partitioning, etc.). For production hardening, probe with a real write/read.

**Robust probe snippet:**

```js
import { idbPersistence } from "./storage.js";

async function probeIDB(driver) {
  if (!driver.available()) return false;

  try {
    // NOTE: set() may swallow some failures internally; get() is your truth test.
    await driver.set("__probe__", { ok: true }, { ttl: 5_000 });
    const v = await driver.get("__probe__");
    await driver.del("__probe__");
    return !!(v && v.ok === true);
  } catch {
    return false;
  }
}

const cache = idbPersistence({ dbName: "app-cache" });
const ok = await probeIDB(cache);
console.log("IDB usable:", ok);
```

---

# **5. Cross-Tab Compatibility (BroadcastChannel)**

## **5.1 Emission**

When `BroadcastChannel` is available, `idbPersistence()` opens a channel named by `cfg.channel` (default `"rnr-idb"`) and emits messages for operations like `set`, `del`, `clear`, `sweep`. ✅ Confirmed.

## **5.2 Subscription Helper Caveat**

The helper:

```js
export function onIDBBroadcast(dbName, handler) { ... }
```

creates a BroadcastChannel **hard-coded to `"rnr-idb"`**, then filters messages by `m.db === dbName`. ✅ Confirmed. 

> Warning
> If you configure `idbPersistence({ channel: "custom" })`, the built-in `onIDBBroadcast()` helper will **not** hear those messages (it always listens on `"rnr-idb"`).
> If you need a custom channel, implement your own listener with the same channel name you configured.

---

# **6. Compression + Encryption Compatibility**

## **6.1 Best-effort by design**

Both compression and encryption are explicitly **best-effort**:

* failures are swallowed
* data falls back to the uncompressed/unencrypted path

✅ Confirmed by source (try/catch around both). 

### **Compression**

Compression requires:

* `cfg.payload.useCompression === true`
* `meta.compress === true` on the specific `set()`
* `CompressionStream` + `DecompressionStream` availability
* payload length > 64 bytes

✅ Confirmed.

### **Encryption**

Encryption requires:

* `cfg.payload.useEncryption === true`
* crypto configured (`cfg.crypto.key` or `cfg.crypto.deriveKey`)
* `crypto.subtle` availability

✅ Confirmed.

> Note
> `set()` does not accept a per-entry `encrypt` flag. Encryption is effectively “global on/off” via `payload.useEncryption`. ✅ Confirmed (encryption decision is derived from config, not `meta`). 

---

# **7. Snapshot Import/Export Compatibility (Important Limitations)**

This chapter is about compatibility, so this is worth calling out explicitly:

## **7.1 `exportIDBSnapshot()` can silently lose decoded values**

`exportIDBSnapshot()` attempts to decode stored values. For inline values it first tries:

* `DEFAULT_CODEC.deserialize(_u8ToStr(buf))`

…and if that fails, it tries `decodeValue(buf, rec)`.

However, in this file `decodeValue()` is **scoped inside** `idbPersistence()` and is **not available** to `exportIDBSnapshot()` (which is a separate top-level export). This means:

* compressed/encrypted payloads cannot be decoded by `exportIDBSnapshot()`
* chunked payloads (which always call `decodeValue(joined, rec)`) cannot be decoded either
* decode failures are caught, and the export continues with `value: null`

✅ Confirmed by source structure and call sites.

> Warning
> If you use snapshots as a real backup/migration mechanism, you should **disable chunking, compression, and encryption** (or accept that exported values may be `null`).

## **7.2 Safe config preset for “snapshot-friendly” stores**

To maximize snapshot correctness:

* disable chunking (`maxChunkBytes: 0`)
* disable compression/encryption (`useCompression: false`, `useEncryption: false`)
* keep codec JSON (default)

```js
import { idbPersistence } from "./storage.js";

const cache = idbPersistence({
  dbName: "rawnode-reactive-cache",
  payload: {
    maxChunkBytes: 0,        // disables chunking
    useCompression: false,   // snapshot-safe
    useEncryption: false     // snapshot-safe
  }
});
```

✅ Confirmed: chunking is only enabled when `maxChunkBytes > 0` and payload length exceeds it.

---

# **8. Scheduler Compatibility Notes**

## **8.1 Module-wide default**

The module has a global scheduler policy:

* default: `{ mode: "microtask", sliceMs: 7 }`

✅ Confirmed.

## **8.2 What happens if RAF / Idle are missing?**

Even if you set:

* `mode: "raf"` but RAF is missing
* `mode: "idle"` but requestIdleCallback is missing

…the scheduler **does not throw**; it simply yields via `Promise.resolve()` (microtask-style). ✅ Confirmed by `_yieldOnce()`. 

**Compatibility implication:** you can ship one config across environments and it will degrade safely.

---

# **9. RawNode / WordPress Integration Constraints (Practical)**

This module is intentionally “pure storage”:

* No DOM dependency
* No RawNode framework dependency
* No bundler assumptions (ESM import expected)

✅ Confirmed: all imports are internal/no-deps; environment guards are used for platform APIs. 

Practical deployment notes:

* If your environment aggressively restricts storage (embedded webviews, hardened privacy contexts), IndexedDB may be absent or fail to open — use `available()` + a probe (see §4.4).
* If you rely on cross-tab coordination, ensure BroadcastChannel exists (or provide your own alternative sync).
* If you embed this in multi-site environments, choose `dbName` carefully to avoid collisions.

---

# **10. Summary: Compatibility Checklist**

Use this checklist when deciding how to configure `storage.js` in production:

* ✅ Need persistence? Ensure IndexedDB works (`available()` + probe).
* ✅ Need cross-tab invalidation? Use default `"rnr-idb"` channel or implement a custom listener.
* ✅ Need Unicode correctness? Ensure `TextEncoder/TextDecoder` exist. 
* ✅ Need snapshot export/import as a real backup? Disable chunking/compression/encryption.
* ✅ Need to run in SSR? Expect memory fallback (non-persistent) + one-time warning.
* ⚠️ Expect UMD/global build? Not present in the provided file despite header comment. 

---

Reply: **“Begin Chapter 12”** to continue.

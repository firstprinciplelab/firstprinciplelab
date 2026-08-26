# **RawNode Reactive — storage.js Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

## Table of Contents (Full Document)

* **CHAPTER 1 — Introduction & Core Philosophy**
* **CHAPTER 2 — When to Use It vs Not Use It**
* **CHAPTER 3 — Mental Model (How It Works Internally)**
* **CHAPTER 4 — Quick Start (Minimal, Copy/Paste Examples)**
* **CHAPTER 5 — API Reference: Scheduler + Legacy Driver**
* **CHAPTER 6 — API Reference: `idbPersistence()` Driver (Exhaustive)**
* **CHAPTER 7 — API Reference: Maintenance & Introspection Helpers**
* **CHAPTER 8 — Configuration & Options Deep Dive**
* **CHAPTER 9 — Recipes (8+ Real-World Patterns)**
* **CHAPTER 10 — Performance Characteristics & Optimizations**
* **CHAPTER 11 — Debugging & Troubleshooting**
* **CHAPTER 12 — Security, Safety, and Compatibility**
* **CHAPTER 13 — FAQ + Reference Appendix**

---

# **1. Introduction**

`storage.js` is RawNode Reactive’s **IndexedDB-backed persistence module**: a **build-free**, **zero-dependency** storage layer that provides:

* A **legacy IndexedDB adapter** for backwards compatibility (`createIDBDriver`, also the `default` export)
* A **new, feature-complete persistence driver** (`idbPersistence`) for modern cache/resource persistence
* **Cooperative scheduling** for non-blocking bulk operations
* **TTL-based soft eviction**, **tag indexing**, **chunking**, optional **compression** and **encryption**, plus **cross-tab broadcast**
* A small set of **maintenance helpers** for quota awareness, compaction, sweeping, and snapshot import/export

✅ Confirmed by the module’s implementation and exports. 

> Note
> This module is written for **browser ES2020 environments** and includes **runtime guards** so it can degrade gracefully when IndexedDB is unavailable (e.g., SSR). 

---

# **2. What Problem Does storage.js Solve?**

Modern reactive apps often need a persistent layer for:

### **✔ Problem 1 — “I need caching that survives reloads”**

Reactive apps frequently fetch data (resources), compute derived state (memos), and hydrate UI. Without persistence, every reload starts cold.

✅ `idbPersistence()` provides a simple key/value interface (`get`, `set`, `del`, `scan`, etc.) backed by IndexedDB. 

---

### **✔ Problem 2 — “Large writes freeze the UI”**

Persisting many records (or very large records) can block the main thread if done in one synchronous burst.

✅ This module uses a cooperative scheduler pattern (`microtask`, `raf`, `idle`) and time-slicing via an internal loop to keep the UI responsive during chunked/batched operations. 

---

### **✔ Problem 3 — “I need eviction policies, not infinite growth”**

Caches must expire data.

✅ The driver supports TTL via `expiresAt` and implements **soft eviction** (expired entries return `null` and are deleted best-effort). 

---

### **✔ Problem 4 — “I need to group entries (tags) and query by them”**

Real caches want group invalidation (e.g., “invalidate everything tagged `user:42`”).

✅ The driver can maintain tag metadata and a `tags` store/index to enable tag-based scans. 

---

### **✔ Problem 5 — “Some payloads are too big (or too risky) to store naïvely”**

Some values are large (chunking needed), some benefit from compression, and some must be protected (encryption).

✅ This module includes:

* **Chunking** into a separate `chunks` object store when payload exceeds `maxChunkBytes` 
* Optional **gzip compression** (when supported) 
* Optional **AES-GCM encryption** via Web Crypto (when supported and configured) 

---

### **✔ Problem 6 — “Cross-tab state needs coordination”**

If two tabs mutate the same cache, you often want an invalidation signal.

✅ The driver publishes best-effort change notifications through `BroadcastChannel` when available. 

---

# **3. Why a Persistence Driver Instead of “Just localStorage”?**

`localStorage` is synchronous, string-only, and global-locking. By contrast, `storage.js` is built around these principles:

### **1) Async by default**

IndexedDB is async and avoids blocking the UI thread for most operations.

✅ All primary methods return Promises; bulk work is explicitly sliced/yielded. 

### **2) Typed payload pipeline**

Values go through a consistent pipeline:

* `serialize(value)` → bytes
* optional compress → bytes
* optional encrypt → bytes
* checksum → verify later

✅ Confirmed in `encodeValue` / `decodeValue`. 

### **3) Designed for caches (not just “storage”)**

Features like TTL, tags, sweeping, and compaction are cache-first.

✅ Confirmed across `set/get/sweep/compact`. 

> Tip
> If you only need “save a string and read it later”, `localStorage` can be fine.
> If you need **non-blocking persistence**, **expiration**, **query-like scans**, and **large-payload safety**, `storage.js` is the right tool.

---

# **4. Relationship to the RawNode Reactive Framework**

`storage.js` is **framework-aligned** but **not framework-dependent**:

### **It can be used independently**

✅ There are no imports and no coupling to other RawNode Reactive modules. Everything used is a browser primitive (IndexedDB, BroadcastChannel, Web Crypto, etc.). 

### **It becomes more valuable inside RawNode Reactive**

Within RawNode Reactive apps, this module typically underpins:

* **resource caching** (avoid refetching)
* **SSR → hydration** persistence strategies (where appropriate)
* **session-like state** that should survive reloads
* **cross-tab invalidation** patterns for data consistency

> Note
> This chapter describes integration goals conceptually. The module itself exposes **generic primitives** (drivers + helpers) and does not require signals/effects to function.

---

# **5. Philosophical Goals of storage.js**

`storage.js` is engineered around “developer joy” goals that are unusually strict for a persistence layer:

### **1) Zero dependencies**

✅ Everything is implemented with native APIs (no external packages). 

### **2) Backwards compatibility**

✅ It ships a legacy driver (`createIDBDriver`) and keeps it as the `default` export to avoid breaking older imports. 

### **3) Non-blocking UI is the default**

✅ Bulk operations are time-sliced and can yield on `microtask`, `raf`, or `idle` scheduling modes. 

### **4) Best-effort resilience**

✅ Many operations are implemented as **best-effort**:

* Broadcast is “try/catch and continue”
* Compression/encryption failures fall back without crashing
* Expired entries are removed lazily (“soft eviction”)

This favors “app keeps running” over strict failure. 

### **5) Safe-by-default decoding**

✅ The driver includes an integrity check (Adler-32) and throws on checksum mismatch during decode, which is then caught by callers like `get()` and treated as a `null` load (with `onError` invoked). 

> Warning
> “Best-effort resilience” means some failures become **silent nulls** (especially on decode). This is often correct for caches, but you must design your app expecting cache misses.

---

# **6. Who Should Use storage.js?**

This module is ideal for developers who want:

* **A real persistence layer** without adopting a third-party storage library
* **Cache semantics** (TTL + sweeping + compaction) instead of “forever storage”
* **Bulk-friendly APIs** (`mget`, `mset`, `scan`) that won’t freeze the UI
* **Cross-tab coordination** using browser-native channels
* **SSR-safe behavior** with a memory fallback when IndexedDB is unavailable

✅ All of these capabilities are present in the driver’s surface and fallback behavior. 

---

## Status Markers Used in This Documentation

* ✅ **Confirmed** — behavior is directly implemented in the provided source
* ⚠️ **Needs verification** — a claim is implied by comments or incomplete patterns, but not fully proven by code
* 🧪 **Experimental / optional** — feature is available but environment-dependent or best-effort

### ⚠️ Needs verification (called out early)

* The file header comment mentions a “tiny UMD footer at bottom”, but **no UMD/global export surface is shown in the provided source**. This documentation will treat the module as **ESM-first** unless later chapters reveal a true UMD footer. 

---

## Chapter 1 Summary

* `storage.js` is RawNode Reactive’s **persistence driver** module: legacy adapter + modern IndexedDB cache driver.
* It prioritizes **non-blocking scheduling**, **cache correctness** (TTL, sweeping), and **large-payload practicality** (chunking).
* It is **standalone**, **zero dependency**, and **degrades gracefully** when IndexedDB is unavailable.

---

Reply: **“Begin Chapter 2”** to continue.

# **RawNode Reactive — Store.js Documentation**

## **Table of Contents**

1. **Chapter 1 — Introduction & Core Philosophy** *(this chapter)*
2. **Chapter 2 — Mental Model & Internal Architecture**
3. **Chapter 3 — Quick Start**
4. **Chapter 4 — API Reference: Public Surface**
5. **Chapter 5 — API Reference: Params, Vault, Remote Sync, Live Sync**
6. **Chapter 6 — Configuration & Options Deep Dive**
7. **Chapter 7 — Recipes I: Common Application Patterns**
8. **Chapter 8 — Recipes II: Advanced Integration Patterns**
9. **Chapter 9 — Performance Characteristics & Optimizations**
10. **Chapter 10 — Debugging & Troubleshooting**
11. **Chapter 11 — Security & Safety Notes**
12. **Chapter 12 — Compatibility**
13. **Chapter 13 — FAQ**
14. **Chapter 14 — Reference Appendix**

---

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`resources/assets/js/reactive/core/Store.js` is RawNode Reactive’s **application state coordinator**. It is not just a plain key/value store: it combines a **persistent app cache**, a **non-persistent UI/flash cache**, a **TTL-backed model cache**, an **opt-in encrypted vault**, **optional remote snapshot persistence**, **optional RawNode.Live realtime sync**, and a **router-friendly param resolution layer** behind one exported singleton: **`store`**. That makes it the right choice when you want one central state authority for a RawNode Reactive app without stitching together several unrelated utilities yourself. 

What makes this module special is its **multi-lifetime** view of state. Durable state such as `user` or `theme` lives in a persistent cache. Flash-style state such as `notifications`, `errors`, and `old` input is explicitly routed into a non-persistent cache. Model lookups get their own cache. Sensitive values can live in a vault that is encrypted at rest. Remote and live sync are available, but only when you opt into them. This is a very different philosophy from reducer-only stores or one-bucket global objects. 

> **Note**
> The only public export from this file is **`store`**, created as `new GlobalStore()`. The helper function `createRoutedCache()` and the classes `EncryptedVault`, `RemoteSnapshotSync`, and `GlobalStore` are implementation details of this module file, not separate documented exports. 

### **Public Surface at a Glance**

| Surface               | Kind             | Public? | Purpose                                      |
| --------------------- | ---------------- | ------- | -------------------------------------------- |
| `store`               | singleton object | **Yes** | The application-facing store instance        |
| `createRoutedCache()` | function         | No      | Routes keys between persistent and UI caches |
| `EncryptedVault`      | class            | No      | Internal encrypted-at-rest storage layer     |
| `RemoteSnapshotSync`  | class            | No      | Internal server snapshot sync layer          |
| `GlobalStore`         | class            | No      | Internal class used to construct `store`     |

The distinction matters: the documentation for this module is ultimately documentation for the exported **singleton store contract**, while the internal names explain how that contract behaves. 

---

# **2. What Problem Does Store.js Solve?**

Modern frontend state usually falls apart in the same places:

### **✔ Challenge 1 — Not all state should live the same way**

A logged-in user, a theme preference, validation errors, a toast, and a decrypted secret do **not** have the same lifetime or safety requirements.

### **✔ Challenge 2 — “Global store” often becomes “global junk drawer”**

Once everything shares one bucket, flash state gets persisted by accident, temporary errors survive reloads, and “old input” starts leaking across tabs.

### **✔ Challenge 3 — Routing and state are often disconnected**

Route params often need transformation, validation, caching, and reverse serialization for URL generation.

### **✔ Challenge 4 — Sync is usually bolted on later**

Cross-tab state, cross-device live state, and server-backed snapshot sync are often separate systems with separate APIs.

### **✔ Challenge 5 — Sensitive state is easy to mishandle**

Teams often need lightweight client-side at-rest protection for stored secrets, but do not want an entirely separate persistence stack.

---

# **Store.js solves this by treating state as layers, not as one blob.**

### **✓ Persistent application state**

The module creates an `appCache` for durable app data and enables persistence plus cross-tab broadcast on it. 

### **✓ Ephemeral UI and flash state**

`notifications`, `errors`, and `old` are routed into a dedicated UI cache that is **not** persisted and **not** broadcast. Even serialization and hydration default to the persistent cache only. 

### **✓ Cached model-style route resolution**

The store can register param resolvers, validate incoming param values, cache resolved models, and serialize model objects back into route keys. 

### **✓ Optional encrypted vault storage**

Sensitive values can be kept in an internal cache and persisted as an encrypted snapshot blob, derived from a passphrase or an existing `CryptoKey`. 

### **✓ Optional remote and realtime synchronization**

The module can push/pull whole cache snapshots over HTTP, and it can bridge cache changes into `RawNode.Live` rooms for live sync. 

---

# **3. The Core Philosophy of Store.js**

The fastest way to understand this file is:

## **Store.js is a policy layer built on top of `createCache()`**

`createCache()` already provides the low-level primitives this file depends on: `get`, `has`, `set`, `select`, `subscribe`, `serialize`, and `hydrate`, along with persistence and broadcast options. `Store.js` does not replace that foundation. It composes several caches into a more opinionated application state model. 

That composition is the philosophy:

### **1. One store, multiple lifetimes**

The store does **not** pretend every key is the same.

| State layer          | Backing mechanism                   | Default persistence | Default broadcast       | Intended data                  |
| -------------------- | ----------------------------------- | ------------------- | ----------------------- | ------------------------------ |
| `store.cache.app`    | `appCache` via `createCache()`      | Yes                 | Yes                     | durable app state              |
| `store.cache.ui`     | `uiCache` via `createCache()`       | No                  | No                      | flash/UI-only state            |
| `store.models`       | `createCache()`                     | Yes                 | Yes                     | TTL-cached model data          |
| `store.vault`        | internal cache + `idbPersistence()` | Encrypted snapshot  | implementation-specific | sensitive values               |
| remote snapshot sync | `RemoteSnapshotSync`                | optional            | N/A                     | whole-app snapshot replication |
| live sync            | `attachLiveSyncedCache()`           | optional            | RawNode.Live            | realtime cache patches         |

This layering is explicitly encoded in the constructor and in the routed-cache wrapper. 

### **2. Transient state should stay transient**

A standout design choice in this file is that `serialize()` and `hydrate()` on the main `store.cache` deliberately target the persistent app cache only. There is a separate `serializeAll()` helper for debugging, but the normal snapshot path excludes UI-only keys. That is a strong sign that the module treats flash state as first-class ephemeral state, not as accidental persistent baggage. 

### **3. Heavy features are opt-in**

The constructor always creates the capabilities, but the expensive or environment-dependent workflows are not started by default:

* the vault exists, but remains locked until `unlock()` receives a passphrase or `CryptoKey`
* remote snapshot sync remains disabled until `enableRemotePersistence()`
* RawNode.Live sync remains inactive until `enableLiveSync()`

That keeps the base store usable in ordinary apps while allowing advanced behavior when needed. 

### **4. Routing is part of state, not a separate afterthought**

The param system is a quiet but important part of this module’s philosophy. The store can register route param resolvers, alias route param names, cache resolved models, serialize model objects back into route-safe values, and expose an Express-ish middleware adapter. In other words, this module treats route-model binding as a store concern, not as an unrelated router plugin. 

### **5. Reactive consumption should feel natural**

`getAsSignals()` returns a proxy that preserves the store’s real methods and properties, but treats unknown property reads as `cache.select(prop)` lookups. That gives components and templates a signal-style way to observe store state without giving up method calls such as `login()`, `logout()`, or `toggleTheme()`. 

---

# **4. Relationship to the RawNode Reactive Framework**

`Store.js` sits at an important intersection in RawNode Reactive.

## **It is built from internal reactive infrastructure**

The store relies on:

* **`createCache()`** for reactive key/value state, persistence hooks, broadcast, selection, subscriptions, and snapshots
* **`idbPersistence()`** for the encrypted vault’s persisted snapshot storage
* **`attachLiveSyncedCache()`** for optional realtime cache patch replication through `RawNode.Live` rooms 

## **It is router-aware**

The file’s param APIs are designed to work with route generation and route resolution flows:

* `param()` registers a resolver
* `serializeParam()` turns objects into route keys when possible
* `resolveParam()` turns raw params into resolved models
* `paramMiddleware()` adapts this flow into an Express-like middleware signature 

## **It is state-first, not view-first**

This module does not render HTML, patch DOM, or morph views. It exists to make state durable, reactive, and portable across application boundaries.

## **It is singleton-first**

The file exports a single application-wide `store`. That makes it feel natural inside a typical SPA or server-driven frontend, but it also means the module is intentionally opinionated about “one app, one store.” 

### **At-a-Glance Architecture**

```text
UI / Controllers / Router
          |
          v
        store
   ------+-----------------------------+------------------+-----------------
         |                             |                  |
         v                             v                  v
   store.cache                    store.models       store.vault
   (app/ui routed)               (TTL cache)        (encrypted at rest)
         |
         +--> optional remote snapshot sync (HTTP GET/PUT)
         |
         +--> optional RawNode.Live sync (room patch events)
         |
         +--> getAsSignals() for reactive key access
```

This is the real shape of the module: one exported object coordinating several state domains and several synchronization modes. 

---

# **5. When to Use It vs Not Use It**

| Use `Store.js` when…                                                                 | Reach for a different pattern when…                                                             |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| you want **one application-wide state authority**                                    | you need **multiple isolated store instances** from this module’s public API                    |
| you need **durable app state and ephemeral flash/UI state** in the same interface    | you want a **strict reducer/action/event-log architecture**                                     |
| your router needs **param resolution, aliasing, reverse serialization, and caching** | your routing layer should remain completely **model-agnostic**                                  |
| you want **optional encrypted-at-rest client storage**                               | you need **true security against XSS** rather than at-rest protection                           |
| you want **optional server snapshot sync** or **optional RawNode.Live sync**         | you do not want any store layer making networking or sync decisions                             |
| your app fits a **singleton store model**                                            | you need guaranteed **per-request SSR isolation** without wrapping or resetting singleton state |

The last two points are especially important. This file exports a singleton `store`, not a public `createStore()` factory, so it is naturally suited to a browser app or a carefully managed shared frontend runtime. If you need request-scoped state on a long-lived server process, treat that as an architectural constraint you must handle around this module. 

---

# **6. Safety, Boundaries, and Important Code-Truth Notes**

### **Vault encryption is at-rest protection only**

The source is explicit: the AES-GCM passphrase-derived key protects data “at rest” and **does not protect against XSS**. While unlocked, decrypted values remain in memory inside the vault cache. 

> **Warning**
> `store.vault` is useful for disk-at-rest protection, shared-device protection, or reducing exposure of persisted plaintext. It is **not** a defense against malicious scripts running in your page.

### **UI keys are intentionally excluded from normal snapshots**

`notifications`, `errors`, and `old` are routed to `uiCache`, and the routed cache’s default `serialize()` / `hydrate()` only touch the persistent app cache. That means flash state will not survive ordinary snapshot persistence unless you explicitly use the debug-oriented `serializeAll()` helper. 

### **Remote sync is app-state-only**

`enableRemotePersistence()` wraps `this.appCache`, not the routed UI cache, so server snapshot sync is intentionally about durable app state rather than flash/UI state. 

### **Live sync depends on runtime availability of `RawNode.Live`**

If `globalThis.RawNode?.Live` is unavailable, the live-sync adapter logs a warning and returns a harmless object with `detach() {}`. In other words, live sync is optional at runtime, not just at configuration time. 

### **Code-truth note: verify live-sync key filtering in your app**

`store.enableLiveSync()` builds an `allow` array and passes it into `attachLiveSyncedCache()`, but the live-sync adapter shown here reads `allowKeys` and `denyKeys`. That means the intended default filter behavior should be treated as something to verify in your actual integration rather than something you should assume from comments alone. 

### **Persistence has environment fallbacks**

The IndexedDB persistence layer includes an in-memory fallback when IndexedDB is unavailable. That makes the broader store architecture more tolerant in non-browser or limited environments, but it also means persistence guarantees depend on environment capabilities. 

---

# **7. Who Should Use This Module?**

`Store.js` is a strong fit for developers who want:

* a **single store** for an entire RawNode Reactive frontend
* **real separation** between durable state and flash/UI state
* **router-aware data resolution** without hand-writing lookup glue everywhere
* an **opt-in encrypted vault** for persisted sensitive values
* **cross-tab**, **server snapshot**, or **RawNode.Live** synchronization paths
* a store that can be consumed through **signal-style selectors** without losing normal method calls 

It is especially attractive in apps that mix SPA behavior, server-driven validation flows, persistent preferences, and route-model-style resolution. The built-in defaults for `user`, `theme`, `notifications`, `errors`, and `old` show that this store is designed for exactly that kind of hybrid application state. 

---

# **8. A Tiny Taste of the Module**

This is **not** the full quick start yet. It is just a feel for the shape of the API.

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

// Durable app state
store.login({ id: 1, name: "Ada" });
store.toggleTheme();

// Flash/UI state
store.setErrors({ email: ["Email is required."] });

// Reactive consumption
const $store = store.getAsSignals();

console.log($store.user());    // selected state getter
console.log($store.theme());   // "light" or "dark"
console.log($store.errors());  // UI-only flash state
```

What matters here is not the syntax alone. What matters is the philosophy behind it: **one public store object, multiple state lifetimes, opt-in sync layers, and router-aware data handling**. That is the defining identity of `Store.js`. 

---

# **9. Summary**

`Store.js` is RawNode Reactive’s **state orchestration module**. It exports a singleton `store` that deliberately separates **durable application state**, **ephemeral UI state**, **TTL-cached model data**, **encrypted-at-rest values**, and **optional remote/live synchronization**. It is opinionated in the right places: it prefers one application-wide store, keeps flash data out of ordinary persistence, and treats routing, caching, and synchronization as connected concerns rather than separate subsystems. 

In the next chapter, the documentation will move from philosophy to mechanics and show exactly **how the store is wired internally**, how data flows between caches, how routing and snapshots interact with those caches, and where the module’s most important state transitions happen.

---

Reply: **“Begin Chapter 2”** to continue.

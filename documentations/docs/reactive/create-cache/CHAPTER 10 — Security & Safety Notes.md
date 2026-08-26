# **RawNode Reactive — create-cache.js Documentation**

## **CHAPTER 10 — Security & Safety Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`create-cache.js` (`createCache()`) is a **client-side cache** with advanced behavior: TTL, SWR, LRU eviction, optional persistence, optional cross-tab sync, deduped prefetching, resource handles, plugins, and offline-safe optimistic mutation.

That feature set also creates **real security and safety surfaces**—especially around:

* **Persistence** (values can be written to `localStorage` / `IndexedDB`)
* **Cross-tab sync** (values can be sent over `BroadcastChannel`)
* **SSR snapshots** (`serialize()` output may be embedded into HTML)
* **Offline optimistic mutation** (mutations can be persisted to a queue)
* **Observability hooks** (plugins + `onError` can leak data via logging)

This chapter is the “guard rails” for using this module responsibly in production.

> **Warning**
> A cache is not secure storage. Anything stored in JS-accessible storage can be read by **any JavaScript executing on the same origin** (including third-party scripts, browser extensions, and XSS payloads). Treat the cache as **performance infrastructure**, not as a safe vault for secrets.

---

# **2. Security Mental Model**

To reason about security here, think in terms of **data surfaces**:

## **2.1 What counts as “sensitive data”?**

In a cache context, “sensitive” commonly includes:

* Access tokens / refresh tokens
* Session identifiers
* CSRF secrets
* API keys
* User PII (emails, phone numbers, addresses)
* Private server responses you wouldn’t want exposed in devtools or storage

If you wouldn’t be happy seeing it in **DevTools → Application → Local Storage / IndexedDB**, then don’t persist it.

## **2.2 Threats this module can’t solve**

✅ Confirmed by browser reality, not by “cache design”:

* **XSS** defeats client-side secrecy. If an attacker runs JS on your origin, they can read memory, storage, and channels.
* **Untrusted third-party scripts** can also read your cache if it’s persisted or broadcast.
* **Browser extensions** can often read page state.

This module can help you **limit accidental exposure** and **reduce blast radius**, but it cannot “secure secrets in JS”.

---

# **3. Data Surfaces: Where Your Cache Data Can Go**

This is the practical map of “what might leave RAM”:

## **3.1 Surface matrix**

| Surface                                        | Enabled by                                    | What can be exposed                                                           | Default |
| ---------------------------------------------- | --------------------------------------------- | ----------------------------------------------------------------------------- | ------- |
| **In-memory (RAM)**                            | always                                        | values readable by any JS on page                                             | ✅ ON    |
| **Persistence** (`localStorage` / `IndexedDB`) | `persist: true`                               | values written to origin storage                                              | ❌ OFF   |
| **Cross-tab sync** (`BroadcastChannel`)        | `broadcast: true` (and BC support)            | values sent to other tabs on same origin (and any script joining the channel) | ❌ OFF   |
| **SSR snapshot**                               | calling `serialize()` and embedding output    | values copied into HTML or JS payload                                         | opt-in  |
| **Offline queue persistence**                  | `offline.queue: true` **and** `persist: true` | queued mutation payload persisted (includes values)                           | ❌ OFF   |

## **3.2 Defaults are conservative (good)**

✅ Confirmed:

* `persist` defaults to `false`
* `broadcast` defaults to `false`
* `offline.queue` defaults to `false`

So **nothing writes to storage or cross-tab by default**—you must opt in.

> **Tip**
> Keep **two caches** in real apps:
>
> * a **public cache**: persisted + broadcast OK (static content, product lists, etc.)
> * a **private cache**: memory-only, no broadcast, no serialization

---

# **4. Security-Relevant Controls in createCache()**

This chapter focuses on the knobs that actually change security posture.

## **4.1 Options that impact security**

| Option                  | Type                 |         Default | Security impact                                                                           |
| ----------------------- | -------------------- | --------------: | ----------------------------------------------------------------------------------------- |
| `persist`               | `boolean`            |         `false` | Writes cache snapshot to browser storage via underlying ReactiveMap persistence.          |
| `persistKey`            | `string`             |   `"rnr-cache"` | Storage namespace **and** channel key. Affects who can collide with / observe your cache. |
| `broadcast`             | `boolean`            |         `false` | Enables cross-tab syncing via `BroadcastChannel` when supported.                          |
| `onError`               | `(err, ctx) => void` | logs to console | Logging can leak secrets (keys, values, server errors). Override for production.          |
| `hash`                  | `(key) => string`    |        built-in | Poor hashing can enable collisions → “cache poisoning” inside your own app.               |
| `offline.queue`         | `boolean`            |         `false` | May persist mutation payload (including values) when combined with `persist: true`.       |
| `serialize({ filter })` | function             |             n/a | Controls what data is exported for SSR/hydration (potentially embedded into HTML).        |

---

# **5. Feature-Specific Security & Safety Notes**

## **5.1 Persistence (localStorage / IndexedDB)**

### ✅ Confirmed behavior

When you enable `persist: true`, `createCache()` configures the underlying ReactiveMap persistence.

* The persisted snapshot includes **values** and metadata.
* In ReactiveMap, `toJSON()` stores entries as `[primKey, value, meta]`.
* Non-primitive keys are persisted as their **hash** only (primitive key becomes `undefined`, and the hash is used as the key on restore).

### What this means in practice

* **Anything you cache can be written to storage.**
* Data persists across reloads (depending on the driver and browser).
* If you cache API responses that include PII or secrets, those can land in storage.

> **Warning**
> Persistence is “best-effort” and **not encrypted**. Do not store secrets in a persisted cache.

### Safe pattern: persist only “public” keys

Use **multiple caches** or filter what you serialize. For persistence itself, you don’t get a built-in “persist filter” at the `createCache()` layer, but you *can* structure keys so your persisted cache only stores non-sensitive data.

```js
import { createCache } from "./create-cache.js";

const publicCache = createCache({
  persist: true,
  persistKey: "public-content",
  broadcast: true,
});

const privateCache = createCache({
  persist: false,
  broadcast: false,
});

// ✅ OK to persist
publicCache.set("public:homepage-products", { items: [/*...*/] });

// ❌ keep private in memory only
privateCache.set("private:session", { token: "..." });
```

### Safe pattern: avoid caching tokens entirely

If you need auth, prefer:

* HttpOnly cookies (server-managed)
* server-side sessions
* short-lived access tokens kept in memory only (not persisted)

---

## **5.2 Cross-tab Sync (`broadcast: true`) and Data Leakage**

### ✅ Confirmed behavior

If `broadcast: true` and the environment supports `BroadcastChannel`, the underlying ReactiveMap may open a channel named:

* `rnr-rxmap:<persistKey>`

and it can broadcast messages that include:

* the hashed key
* the original key
* the full value payload
* TTL/tags metadata

### Why this matters

Any script running on the same origin can do:

```js
new BroadcastChannel("rnr-rxmap:public-content").onmessage = console.log;
```

…and observe messages.

> **Warning**
> Cross-tab sync is a convenience feature, not a security boundary. If you enable it, you are explicitly choosing to copy values across tabs via a shared channel.

### Hardening recommendations

* **Never broadcast secrets**, even if you trust your code.
* Use a **unique `persistKey`** per logical app to reduce accidental collisions.
* Treat `broadcast: true` as “public cache only”.

```js
const cache = createCache({
  persist: true,
  persistKey: "myapp:v1:public",
  broadcast: true, // ✅ for public data
});
```

> **Note**
> In the code version documented here, cross-tab sync is **BroadcastChannel-only**. If `BroadcastChannel` is unavailable, cross-tab syncing becomes a no-op (it does not fall back to storage events).

---

## **5.3 SSR Snapshots (`serialize()` / `hydrate()`) and XSS Risk**

`serialize()` is powerful: it exports cache state for SSR → hydration workflows.

### ✅ Confirmed behavior

* `serialize()` returns `{ v, entries }`
* Entries include cached **values**
* `hydrate(snap)` restores entries in a **time-sliced** way to avoid jank

### The security pitfall

If you embed the JSON into HTML incorrectly, you can introduce XSS via:

* `</script>` breaking out of script tags
* `<` characters being interpreted by the HTML parser in certain contexts

### Safe embedding pattern (minimal, copy/paste)

```js
// Server-side (Node/SSR-like pseudo code)
function safeJsonForInlineScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

// Example usage:
const snap = cache.serialize({
  filter: (key, value, meta) => String(key).startsWith("public:")
});

const html = `
  <script>
    window.__CACHE_SNAPSHOT__ = ${safeJsonForInlineScript(snap)};
  </script>
`;
```

### Safe hydration on the client

```js
import { createCache } from "./create-cache.js";

const cache = createCache({ persist: false });

cache.hydrate(window.__CACHE_SNAPSHOT__);
```

> **Tip**
> Always use `serialize({ filter })` in production SSR to keep the snapshot “small and safe”.
> A good default is: **only public / anonymous data**.

---

## **5.4 Optimistic Mutation + Offline Queue Persistence**

`mutate()` supports an optional offline queue when:

* `offline.queue: true`
* and (for persistence) `persist: true`

### ✅ Confirmed behavior

When offline queue is enabled:

* `createCache()` creates an offline queue namespace: `"rnr-cache:" + persistKey`
* Queue storage is:

  * `"indexeddb"` when `persist: true`
  * `"memory"` when `persist: false`

The queue job payload includes:

* `key`
* `optimistic` value
* `prev` value

### The security implication

If your mutation touches sensitive data, and you enable offline queue persistence, that sensitive payload may be written to IndexedDB.

### Safe pattern: memory-only offline queue

If you want optimistic UX but don’t want persisted mutation payloads:

```js
const cache = createCache({
  persist: false,          // 👈 ensures offline queue storage becomes "memory"
  offline: { queue: true },
});
```

### Safe pattern: avoid persisting mutation payloads

If you *must* persist public cache data but also use offline queue:

* ensure mutations do not include secrets
* mutate only “public” resources

```js
await cache.mutate(
  "public:post:123:likes",
  (prev = 0) => prev + 1,
  {
    // remote side-effect (example)
    remote: async (optimistic, prev) => {
      // perform request here
      // return server-authoritative value
      return optimistic;
    },
    rollbackOnError: true,
    conflict: "server-wins",
  }
);
```

> **Warning**
> `remote()` is your code. If it sends credentials, ensure your app handles CSRF/auth safely. The cache does not add security headers or enforce request policy.

---

## **5.5 Hashing, Collisions, and “Cache Poisoning” (Within Your App)**

### ✅ Confirmed behavior

The underlying store uses `hash(key)` as the primary identifier.

If two distinct keys produce the same hash string, they will collide.

### Why that matters

If your keys are derived from untrusted input (e.g. user-provided strings), collisions can cause:

* wrong data returned for a key
* overwriting entries unexpectedly
* confusing SSR snapshots

This is not “remote exploitation” by itself, but it can become a **data integrity** problem (and integrity is part of security).

### Mitigation strategies

1. **Prefer string keys with explicit namespaces**
2. Include enough entropy / uniqueness in key strings (route + params)
3. If you provide your own `hash()`, ensure it’s **stable and collision-resistant enough** for your domain

```js
const cache = createCache({
  hash(key) {
    // Strong convention-based namespacing
    if (typeof key === "string") return "app:s:" + key;

    // If you must use structured keys, stabilize them yourself upstream
    return "app:o:" + String(key);
  },
});
```

> **Note**
> Hash functions here must be synchronous. Browser crypto hashes (SubtleCrypto) are async, so they can’t be dropped in directly.

---

## **5.6 Plugins and `onError`: Observability Can Leak Data**

### ✅ Confirmed behavior

Plugins can receive `key` and sometimes `value` (e.g. on hit), and errors are routed through:

* `policy.onError(err, ctx)`
* plugin `onError(error, ctx)` hooks

The default `onError` logs to console.

### Hardening recommendations

* Override `onError` to **avoid logging secrets**.
* In plugins, do not log entire values; log **hashes** or **redacted summaries**.

```js
const cache = createCache({
  onError(err, ctx) {
    // ✅ log only minimal metadata
    console.error("[cache:error]", {
      message: String(err && err.message || err),
      phase: ctx && ctx.phase,
    });
  },
  plugins: [
    {
      name: "safe-metrics",
      onHit({ key }) {
        // ✅ don’t log values by default
        // console.log("hit", key);
      },
    },
  ],
});
```

> **Warning**
> Plugin errors are swallowed (by design), but plugin *side effects* (like data exfiltration via logging/requests) are not prevented. Treat plugins as trusted code.

---

## **5.7 Safety Note: Size Estimation Calls `JSON.stringify()`**

### ✅ Confirmed behavior

`createCache()` estimates “bytes” for each value using `JSON.stringify(obj).length` as a fallback.

That means:

* values with `toJSON()` methods can affect serialization
* objects with expensive getters can cause surprising work
* circular structures are caught (size becomes `0` in the catch)

### Best practices

* Cache **plain JSON-ish objects** whenever possible.
* Avoid caching objects with heavy getters, DOM nodes, or class instances unless you control them.
* Treat `maxBytes` as a “soft cap”, not an exact accounting tool.

---

# **6. Production Hardening Checklist**

If you want a secure-by-default deployment posture:

### **Recommended baseline**

```js
const cache = createCache({
  persist: false,          // ✅ memory-only
  broadcast: false,        // ✅ no cross-tab value sharing
  offline: { queue: false },
  onError(err, ctx) {
    // ✅ redact by default
    console.error("[cache]", String(err && err.message || err));
  },
});
```

### **If you enable persistence**

* Persist only **public** or **non-sensitive** data
* Use a unique `persistKey` per app/environment
* Consider separate caches: one persisted, one private

### **If you use SSR snapshots**

* Always escape JSON when embedding into HTML
* Always filter exported keys (`serialize({ filter })`)
* Avoid embedding user-private records unless you truly need them on first paint

### **If you enable broadcast**

* Assume other tabs and scripts on origin can receive values
* Broadcast only public data

---

# **7. Security Troubleshooting Matrix**

| Symptom                                    | Likely cause                                      | Fix                                                                       |
| ------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------------------- |
| Sensitive data appears in DevTools storage | `persist: true` on a cache holding private values | Split caches (public vs private) and keep private cache `persist: false`. |
| Another tab seems to “know” about updates  | `broadcast: true` with `persistKey` shared        | Disable broadcast for sensitive caches or use different namespaces.       |
| SSR HTML contains large private payload    | `serialize()` called without filter               | Use `serialize({ filter })` to whitelist keys.                            |
| Cache returns wrong data for a key         | Hash collision or poorly structured keys          | Use namespaced string keys; provide a safer `hash()` if needed.           |
| Logs show sensitive values                 | default `onError` or plugins logging values       | Override `onError`, and sanitize plugin output.                           |

---

# **8. Summary**

`createCache()` is safe to use in production **as long as you treat it like a cache**, not a secure storage layer.

Key takeaways:

* ✅ Defaults are safe: **no persistence**, **no broadcast**, **no offline queue**
* ⚠️ Persistence and broadcast can leak values to storage and other tabs
* ⚠️ SSR snapshots must be embedded safely to avoid XSS
* ✅ Use `serialize({ filter })` and separate caches to reduce exposure
* ✅ Redact logs (`onError`) and keep plugins trusted + minimal

---

Reply: “Begin Chapter 11” to continue.

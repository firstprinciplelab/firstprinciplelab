# **RawNode Reactive Cache — `resources/assets/js/reactive/libs/cache.js` Documentation**

## **CHAPTER 10 — Security & Safety Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Security Scope of `cache.js`**

`cache.js` is a **data caching + persistence + cross-tab coordination facade**. It does **not** touch the DOM, does **not** evaluate code, and does **not** sanitize content.

What it *does* do (security-relevant):

* Writes/reads **cached values** in memory (always).
* Optionally persists cache snapshots to **localStorage / IndexedDB** (directly or via adapters).
* Optionally sends/receives **cross-tab messages** using `BroadcastChannel` or `localStorage` storage events.
* Can enqueue **offline retry jobs** for optimistic mutations (memory by default; **IndexedDB if persistence is enabled**).
* Executes **user-provided functions**:

  * `fetcher` for `prefetch()`
  * `updater` / `remote` in `mutate()`
  * plugin hooks (`useCachePlugin()`)

> Note
> **This chapter is about “how cache behaves”**, not about network auth, CSRF, or server-side rules. Those are owned by your app and fetchers.

---

# **2. Default Safety Posture (What’s On / Off by Default)**

✅ **Confirmed defaults (from module policy):**

* `persist: false` (no persistence unless you enable it)
* `crossTab: false` (no cross-tab sync unless you enable it)
* `optimistic: true` (optimistic/offline queue **is enabled**, but persistence for the queue depends on `persist`)
* `ttl: 0` (no time-based caching unless you set a TTL)
* `maxSize: 1000` entries (memory cap by count)

Why this matters:

* With `persist: false`, cached values live **only in memory**.
* With `crossTab: false`, there is **no inter-tab data propagation**.
* With `optimistic: true`, `mutate(..., { remote })` may queue retry metadata even if the app is offline; when `persist` is later enabled, the queue may become persistent.

> Tip
> If you are handling authentication, personal data, or multi-user switching, consider explicitly configuring the default cache at app boot (even if you keep defaults) so the intent is obvious in code.

```js
import { configureDefaultCache } from "./cache.js";

configureDefaultCache({
  persist: false,
  broadcast: false,     // maps to crossTab
  ttl: 0,
});
```

---

# **3. Data at Rest: Persistence Risks & Hardening**

Persistence is the #1 security concern for any caching layer. Anything persisted can be read by **any script running on the same origin** (which includes XSS scenarios).

## **3.1 Persistence Paths in This Stack**

There are *two* distinct persistence mechanisms you may use:

### **A) Underlying cache persistence (built-in, via `create-cache.js` → `reactive-map.js`)**

When enabled, the underlying `ReactiveMap` can persist a snapshot into:

* **`localStorage`** (JSON string)
* **IndexedDB** (via legacy `createIDBDriver()` storing a snapshot object)

✅ **Confirmed behavior:**

* Data is stored **unencrypted** by default in both paths.
* Persistence is “best effort” (many operations are wrapped in `try/catch` and may fail silently).

**Security implications:**

* Do not persist secrets (tokens, session identifiers, private user payloads).
* Treat persisted cache as “readable by any JS on origin”.

### **B) Facade-level persistence adapter (`registerPersistenceAdapter()` + `snapshot()`/`hydrate()`)**

`cache.js` also supports a **separate** persistence adapter interface:

```ts
type PersistenceAdapter = {
  save(key: string, snap: any): Promise<void> | void
  load(key: string): Promise<any> | any
}
```

✅ **Confirmed behavior:**

* `snapshot({ persistKey })` will call `adapter.save(persistKey, snap)` best-effort.
* `hydrate(null, { persistKey })` can call `adapter.load(persistKey)` best-effort.
* Adapter errors are swallowed (no throw by default).

**Security implications:**

* You control where/how data is stored (good).
* You must also own validation, encryption, quota behavior, and failure visibility (also your responsibility).

---

## **3.2 Risk Table: Persistence Surfaces**

| Surface                                          | What gets stored                                        |                        Where |                         Default | Primary risk                                         | Recommended mitigation                                                    |
| ------------------------------------------------ | ------------------------------------------------------- | ---------------------------: | ------------------------------: | ---------------------------------------------------- | ------------------------------------------------------------------------- |
| Built-in cache persistence (`persist: true`)     | Cache values + meta snapshot                            |  `localStorage` or IndexedDB |                             Off | Secrets at rest readable by origin scripts           | Don’t persist secrets; namespace per app/user; clear on logout            |
| Offline queue persistence (when `persist: true`) | Optimistic mutation payload (incl. `prev`/`optimistic`) | IndexedDB (offline queue DB) | Memory-only when persist is off | Sensitive mutation payload survives reload           | Keep mutation payload minimal; disable optimistic queue for sensitive ops |
| Facade persistence adapter                       | Whatever `snapshot()` produces                          |         Your adapter backend |                             Off | Your adapter might store too much / store insecurely | Encrypt + size limits + explicit error reporting                          |

---

## **3.3 Hardening Pattern: Clear on Logout / User Switch**

Even if you do not persist, clearing cache on identity boundaries is a good safety baseline.

```js
import { getDefaultCache, invalidate } from "./cache.js";

export function onLogout() {
  // Fast: invalidate everything (best-effort)
  invalidate(() => true);

  // Stronger: clear underlying default cache completely
  const cache = getDefaultCache();
  cache.clear("all");          // underlying create-cache.js API
}
```

> Warning
> If you enable `persist`, clearing in-memory is not enough. You must also clear the persistent backend (localStorage/IDB) or rotate the persistence key per user (see next section).

---

## **3.4 Hardening Pattern: Per-User Persistence Keys**

If you persist, **never share one persistence namespace** across users on the same device/browser profile.

✅ **Confirmed:** the facade uses a fixed `persistKey` for its internal default-cache wiring (`"rnr-cache:default"`), while underlying layers may use their own persistence keys (depending on how you configure them).

A safe approach is to disable persistence globally and instead use the adapter path with a user-specific key:

```js
import { registerPersistenceAdapter, snapshot, hydrate } from "./cache.js";
import { idbPersistence } from "./cache.js"; // re-export from storage.js

const driver = idbPersistence({
  dbName: "rawnode-reactive-cache",
  // Keep defaults unless you intentionally enable compression/encryption.
});

registerPersistenceAdapter({
  save: (key, snap) => driver.set(key, snap),
  load: (key) => driver.get(key),
});

export async function bootCacheForUser(userId) {
  const persistKey = `rnr-cache:user:${userId}`;
  await hydrate(null, { persistKey }); // loads if present
  // later, e.g. before navigation away:
  snapshot({ persistKey });
}
```

---

## **3.5 Optional Encryption: `idbPersistence()`**

`storage.js` includes `idbPersistence()` with optional AES-GCM encryption.

🧪 **Optional capability (not used by default)**
✅ **Confirmed details:**

* Encryption is only attempted when `payload.useEncryption === true`.
* If encryption fails, the code **silently falls back** (it does not fail-closed).
* If you provide `crypto.deriveKey`, it is invoked as `deriveKey("")` (empty string).
  This means you should prefer providing a `crypto.key` directly, or make `deriveKey` ignore its parameter and close over a secret.

**Recommended: provide a `CryptoKey` directly** (best practice).

```js
import { idbPersistence, registerPersistenceAdapter } from "./cache.js";

// Example: assume you already have a CryptoKey (app-owned)
const cryptoKey = await window.crypto.subtle.generateKey(
  { name: "AES-GCM", length: 256 },
  true,
  ["encrypt", "decrypt"]
);

const driver = idbPersistence({
  dbName: "rawnode-reactive-cache",
  payload: { useEncryption: true, useCompression: false },
  crypto: { key: cryptoKey, ivBytes: 12 },
});

registerPersistenceAdapter({
  save: (key, snap) => driver.set(key, snap),
  load: (key) => driver.get(key),
});
```

> Warning
> Encryption here is still “application security,” not a silver bullet. If an attacker can execute JS on your origin (XSS), they can access keys and decrypted data.

---

# **4. Data in Transit: Fetchers, Mutations, and Offline Retry**

## **4.1 `prefetch()` Security Notes**

`prefetch(key, fetcher)` will run your `fetcher` and store the resolved value in cache.

✅ **Confirmed:**

* Errors are rethrown (so your app can handle them).
* Plugin hooks and events (`fetch:start`, `fetch:end`) will receive the `key` and possibly the `error`.

**Mitigations:**

* Avoid caching raw HTML unless your rendering path is safe.
* Validate/normalize fetched data before caching (your fetcher is the right place).
* Don’t log full payloads in plugins/events if they can contain secrets.

```js
import { prefetch } from "./cache.js";

await prefetch("profile", async () => {
  const res = await fetch("/api/profile", { credentials: "same-origin" });
  if (!res.ok) throw new Error("profile_fetch_failed");
  const json = await res.json();
  return { id: json.id, name: json.name }; // normalize
});
```

---

## **4.2 `mutate()` + `remote`: Offline Queue Can Persist Payload**

In `create-cache.js`, `mutate(key, updater, { remote })` may enqueue a job with payload:

* `key`
* `optimistic` value
* `prev` value

✅ **Confirmed:**

* If offline queue exists and is enabled, it enqueues a job even if it also runs the remote call immediately.
* Offline queue storage is:

  * `"memory"` when cache persistence is off
  * `"indexeddb"` when cache persistence is on

**Mitigations:**

* Keep optimistic mutation payload minimal (patch objects, not full records).
* For sensitive domains (auth, payments, medical), consider disabling optimistic queue.

### Disable optimistic queue globally

```js
import { setPolicy } from "./cache.js";

// Disables offline queue creation for the default cache facade
setPolicy({ optimistic: false });
```

> Note
> This does not remove optimistic updates entirely; it specifically prevents queue-backed retry behavior in the underlying cache’s mutate flow.

---

# **5. Cross‑Tab & Broadcast Safety**

Cross-tab is powerful, but it expands your trust boundary from “this tab” to “any tab on the same origin”.

## **5.1 Two Different Cross‑Tab Systems Can Be Active**

### **A) Underlying `ReactiveMap` cross-tab (value propagation)**

✅ **Confirmed:**

* When enabled, the ReactiveMap cross-tab channel can broadcast `set` messages that include **key and value** to other tabs.

**Implications:**

* Cached user data can be visible to other tabs running *any* code on your origin.

### **B) Observer-driven cross-tab (invalidation propagation)**

✅ **Confirmed:**

* `createCacheObserver(..., { crossTab })` broadcasts **invalidate / revalidate** signals (not values).
* Messages include a `from` instance id to ignore self-broadcast loops.

**Implications:**

* Lower risk than value propagation, but it can still be abused for “cache thrash” if hostile scripts on origin spam invalidations.

### **C) Optional adapter (`registerCrossTabAdapter`)**

✅ **Confirmed:**

* Adapter messages are app-defined; the facade applies `invalidate` / “nudge” revalidate by invalidating again.
* No strict validation is applied to adapter messages.

**Mitigations:**

* Only enable cross-tab when you actually need it.
* Keep channels/namespaces distinct per app or per sub-system.
* If you use adapters, validate message shapes and only transmit serializable matchers.

---

## **5.2 Safe Matcher Rules for Cross‑Tab**

Avoid sending:

* Functions (predicates) — they won’t serialize meaningfully.
* Extremely large objects — can cause performance issues and memory spikes.

Prefer sending:

* Exact key strings
* Tag strings
* Small `{ keys: [], tags: [] }` specs (like `invalidateMany` accepts)

Example: safe adapter message filter

```js
import { registerCrossTabAdapter } from "./cache.js";

function isSafeMatcher(m) {
  if (typeof m === "string") return true;
  if (Array.isArray(m)) return m.every((x) => typeof x === "string");
  if (m && typeof m === "object") {
    if (m.keys && !Array.isArray(m.keys)) return false;
    if (m.tags && !Array.isArray(m.tags)) return false;
    if ("predicate" in m) return false; // never transmit predicates
    return true;
  }
  return false;
}

registerCrossTabAdapter({
  publish(msg) {
    if (!isSafeMatcher(msg.matcher)) return;
    // ...send via your transport
  },
  subscribe(fn) {
    // ...receive and validate, then:
    // if (isSafeMatcher(msg.matcher)) fn(msg)
    return () => {};
  },
});
```

---

# **6. Key Hygiene: Avoid Leaking Secrets + Avoid Non‑Acyclic Namespace Keys**

## **6.1 Don’t Put Secrets in Keys**

Keys are frequently:

* logged (plugins/devtools)
* broadcast across tabs (if enabled)
* stored in persistence snapshots

**Bad key examples:**

* `user:123?token=...`
* `Authorization: Bearer ...`

**Better key examples:**

* `user:123`
* `session:current`
* `route:/settings/profile`

---

## **6.2 Namespaced Keys Must Be Acyclic When Using `withNamespace()`**

✅ **Confirmed:**

* The namespace facade (`withNamespace(ns)`) uses a minimal `stable()` stringify that **does not support cycles**.

**Mitigation:**

* Use primitives (string/number/boolean) keys inside namespaces.
* If you must use object keys, ensure they are acyclic and small.

```js
import { withNamespace } from "./cache.js";

const userCache = withNamespace("user");

// ✅ good
userCache.set("profile", { name: "A" });

// ⚠️ avoid: cyclic key objects can break stable keying
const a = {};
a.self = a;
// userCache.get(a) // don't do this
```

---

# **7. Plugin + Event Bus Safety**

## **7.1 Plugins Are Privileged Code**

✅ **Confirmed:**

* Plugin hooks run inside try/catch; errors are swallowed.
* Plugins can observe read/write/fetch/invalidate/hydrate/persist events.

**Implications:**

* Plugins can leak sensitive data by logging.
* Plugin failures may be silent (harder to detect in production).

**Mitigations:**

* Treat plugins as trusted, audited code.
* Avoid logging full values; log counts, hashes, or redacted summaries.

```js
import { useCachePlugin } from "./cache.js";

useCachePlugin({
  onWrite({ key }) {
    // ✅ safe-ish: log key only (still consider PII in keys)
    console.debug("[cache] write", String(key));
  },
  onError(err, ctx) {
    console.warn("[cache] error", ctx?.where, err?.message || err);
  },
});
```

## **7.2 Event Bus Can Leak Errors/Keys**

✅ **Confirmed:**

* `emit("fetch:end", { key, ok: false, error })` can include raw error objects.
* `emit("write" | "mutate" | "invalidate")` includes key/matcher.

**Mitigation:**

* In production, prefer structured logs and avoid serializing entire error objects.

---

# **8. SSR + Hydration Safety**

## **8.1 Never Hydrate From Untrusted Snapshots**

Hydration populates your cache with arbitrary values. Even if the cache is not a DOM tool, **your UI may later render cached values**.

**Mitigations:**

* Only hydrate snapshots you generated (server-side) for the same user/session.
* Consider size limits before hydrating.

## **8.2 Safe JSON Embedding Pattern**

If you embed cache snapshots into HTML, use safe JSON serialization to avoid accidental `<script>` breaks.

```js
// server-side or SSR render step
function safeJson(obj) {
  return JSON.stringify(obj).replace(/</g, "\\u003c");
}
```

> Note
> `cache.js` doesn’t provide HTML embedding utilities; this is app-level hygiene.

---

# **9. Summary: Security Hardening Checklist**

✅ Recommended baseline:

* Keep `persist: false` unless you explicitly need it.
* Keep `broadcast/crossTab: false` unless you explicitly need it.
* Clear cache on logout/user switch (`getDefaultCache().clear("all")`).
* Avoid secrets in keys and cached payloads.
* If you persist:

  * Use per-user persistence keys
  * Consider `idbPersistence()` with encryption (understanding it is not fail-closed)
* Keep optimistic mutation payloads minimal; disable offline queue for sensitive mutations.
* Treat plugins as trusted privileged code; avoid logging values.

---

Reply: **“Begin Chapter 11”** to continue.

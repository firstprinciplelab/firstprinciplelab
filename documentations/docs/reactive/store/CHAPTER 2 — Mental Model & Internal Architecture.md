# **RawNode Reactive — Store.js Documentation**

## **CHAPTER 2 — Mental Model & Internal Architecture**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter explains how `Store.js` actually works once the module is imported.

The exported `store` is a **singleton orchestration object** created immediately at module evaluation time. Internally, it is not “one cache.” It is a coordinated system made of:

* a **persistent application cache**
* a **non-persistent UI/flash cache**
* a **TTL-backed model cache**
* an **opt-in encrypted vault**
* an **optional remote snapshot sync layer**
* an **optional RawNode.Live realtime sync bridge**
* a **param registry** for route-model-style resolution
* a **signal bridge** for reactive consumption

That architecture is what gives the module its personality: one public store object, but multiple storage lifetimes and multiple synchronization paths.

---

# **2. The High-Level Architecture**

At runtime, the module looks like this:

```text
                      import { store } ...
                               |
                               v
                    +----------------------+
                    |   GlobalStore        |
                    |  (singleton export)  |
                    +----------+-----------+
                               |
        +----------------------+------------------------+
        |                      |                        |
        v                      v                        v
+---------------+      +---------------+       +------------------+
| appCache      |      | uiCache       |       | models           |
| persist: yes  |      | persist: no   |       | ttl: 10 minutes  |
| broadcast: yes|      | broadcast: no |       | persist: yes     |
+-------+-------+      +-------+-------+       | broadcast: yes   |
        |                      |               +------------------+
        +----------+-----------+
                   |
                   v
            +-------------+
            | store.cache |
            | routed API  |
            +------+------+ 
                   |
     +-------------+--------------------+
     |                                  |
     v                                  v
EncryptedVault                    getAsSignals()
(opt-in unlock)                   Proxy bridge
     |
     v
idbPersistence()  --> encrypted "snapshot" blob

Optional side systems:
- RemoteSnapshotSync(appCache) --> HTTP GET/PUT snapshot sync
- attachLiveSyncedCache(appCache) --> RawNode.Live room sync
- Param registry --> resolveParam()/serializeParam()/middleware
```

---

## **Subsystem Map**

| Subsystem              | Backing mechanism                             | Created immediately? | Persisted by default?                | Broadcast / sync by default?     | Intended data                   |
| ---------------------- | --------------------------------------------- | -------------------- | ------------------------------------ | -------------------------------- | ------------------------------- |
| `store.appCache`       | `createCache()`                               | Yes                  | Yes                                  | Cross-tab yes                    | durable application state       |
| `store.uiCache`        | `createCache()`                               | Yes                  | No                                   | No                               | transient UI / flash state      |
| `store.cache`          | routed facade over `appCache` + `uiCache`     | Yes                  | app-only                             | app-only                         | main user-facing cache API      |
| `store.models`         | `createCache()`                               | Yes                  | Yes                                  | Cross-tab yes                    | cached model / resolver results |
| `store.vault`          | internal `createCache()` + `idbPersistence()` | Yes, but locked      | Encrypted snapshot only after unlock | No automatic broadcast           | sensitive values                |
| `store._remote`        | `RemoteSnapshotSync`                          | No                   | N/A                                  | HTTP pull/push only when enabled | server snapshot sync            |
| `store._params`        | `Map`                                         | Yes                  | No                                   | No                               | canonical param resolvers       |
| `store._paramAliases`  | `Map`                                         | Yes                  | No                                   | No                               | alias → canonical param name    |
| `store.getAsSignals()` | `Proxy`                                       | On demand            | N/A                                  | N/A                              | reactive signal-style access    |

---

# **3. Boot Sequence: What Happens on Import**

The most important mental-model fact in this module is this:

## **Importing the file constructs the store immediately**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";
```

That single import triggers:

1. creation of `appCache`
2. creation of `uiCache`
3. creation of the routed `store.cache` facade
4. creation of `models`
5. creation of `vault`
6. creation of param registries
7. initialization of defaults like `user`, `theme`, `errors`, and `old`

There is no separate `init()` step.

---

## **Boot Order**

| Step | What happens                                                                             | Why it matters                                            |
| ---- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 1    | `appCache` is created with `persist: true`, `persistKey: 'app_state'`, `broadcast: true` | durable app state starts existing immediately             |
| 2    | `uiCache` is created with `persist: false`, `broadcast: false`                           | flash/UI state is isolated from persistence               |
| 3    | `uiKeys` is created as a mutable `Set` seeded from `notifications`, `errors`, `old`      | routing policy becomes configurable at runtime            |
| 4    | old UI keys are removed from `appCache` if already present                               | intended migration cleanup for older builds               |
| 5    | `store.cache` is created with `createRoutedCache(appCache, uiCache, uiKeys)`             | callers now get one cache-like API                        |
| 6    | `models` cache is created with a 10-minute default TTL                                   | param/model resolution gets its own cache                 |
| 7    | `vault` is created but stays locked                                                      | encrypted storage exists, but does nothing until unlocked |
| 8    | `_params` and `_paramAliases` maps are created                                           | route param registry starts empty                         |
| 9    | `_remote` is set to `null`                                                               | remote persistence is disabled by default                 |
| 10   | `_ensureDefaults()` seeds initial keys only when missing                                 | app starts with predictable state                         |

---

## **The store is usable immediately, but hydration is non-blocking**

The dependency caches created by `createCache()` restore persistence through the underlying reactive map, and that restore path is not awaited by `Store.js`.

That leads to an important architectural property:

### **Startup is optimistic and non-blocking**

The store becomes available immediately, while some state may hydrate afterward.

In practice, that means:

* default values may be visible first
* persisted state may arrive later
* remote snapshot pull can also arrive later if enabled

This is intentional. The module prefers **fast startup** over blocking the app until every persistence layer finishes.

> **Note**
> This file itself does not wait for local persistence restore, vault restore, or remote pull before returning the singleton store.

---

## **Example: Inspecting the booted layers**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

console.log(store.cache.get("user"));           // null by default
console.log(store.cache.get("theme"));          // "light" by default
console.log(store.cache.get("notifications"));  // [] by default

console.log(store.appCache !== undefined);      // true
console.log(store.uiCache !== undefined);       // true
console.log(store.models !== undefined);        // true
console.log(store.vault !== undefined);         // true
```

---

# **4. The Routed Cache Model: One API, Two Storage Lifetimes**

The core design choice of this module is the routed cache.

`store.cache` is **not** a standalone cache instance. It is a facade that decides, per key, whether an operation should target:

* `appCache` for durable state
* `uiCache` for transient UI state

---

## **How key routing works**

The routing rule is simple:

```js
const isUiKey = (key) =>
  (typeof key !== "symbol") && uiKeys.has(String(key));
```

So:

* non-symbol keys found in `uiKeys` go to `uiCache`
* every other key goes to `appCache`
* symbol keys always go to `appCache`

---

## **Default routed UI keys**

| Key             | Routed to | Persisted? | Broadcast? | Typical use                |
| --------------- | --------- | ---------- | ---------- | -------------------------- |
| `notifications` | `uiCache` | No         | No         | toasts / transient notices |
| `errors`        | `uiCache` | No         | No         | validation / flash errors  |
| `old`           | `uiCache` | No         | No         | old form input             |

All other keys go to `appCache` unless you extend `store.uiKeys` yourself.

---

## **Why this matters**

This single decision drives most of the module’s behavior:

* `user` and `theme` survive reloads
* `errors` and `old` do not
* cross-tab propagation applies to app state, not flash state
* remote snapshot sync uses app state, not flash state
* `getAsSignals()` also respects this routing because it reads through `store.cache`

---

## **What `store.cache` actually exposes**

The routed facade provides:

* `get`
* `set`
* `del`
* `has`
* `select`
* `subscribe`
* `clear`
* `serialize`
* `hydrate`
* `serializeAll`

It also exposes internal handles for power users:

* `store.cache.app`
* `store.cache.ui`
* `store.cache.uiKeys`
* `store.cache.isUiKey`

---

## **The most important routing rule**

### **Normal serialization ignores UI state**

This is deliberate:

```js
store.cache.serialize()   // appCache only
store.cache.hydrate(...)  // appCache only
```

If you want both sides for debugging, there is a separate helper:

```js
store.cache.serializeAll()
```

That returns:

```js
{
  app: /* app cache snapshot */,
  ui:  /* ui cache snapshot */
}
```

So the architecture draws a very clear line:

### **The public cache API is unified for reading and writing, but split for persistence semantics.**

---

## **Example: The same facade, different destinations**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

// Durable state
store.cache.set("theme", "dark");

// UI-only state
store.cache.set("errors", { email: ["Email is required."] });

console.log(store.cache.app.get("theme"));   // "dark"
console.log(store.cache.ui.get("theme"));    // undefined

console.log(store.cache.app.get("errors"));  // usually undefined
console.log(store.cache.ui.get("errors"));   // { email: [...] }
```

---

## **Dynamic routing is possible**

Because `uiKeys` is a live `Set`, power users can change routing behavior after construction:

```js
store.uiKeys.add("flashBanner");
store.cache.set("flashBanner", { text: "Saved!" });

// future routed operations for "flashBanner" now go to uiCache
console.log(store.cache.ui.get("flashBanner"));
```

> **Warning**
> Changing `store.uiKeys` affects **future routing decisions**. It does not automatically migrate previously stored values between caches.

---

# **5. Default State and State Semantics**

After all internal pieces are created, `_ensureDefaults()` seeds missing values.

## **Seeded defaults**

| Key             | Default value | Routed destination |
| --------------- | ------------- | ------------------ |
| `user`          | `null`        | `appCache`         |
| `theme`         | `"light"`     | `appCache`         |
| `notifications` | `[]`          | `uiCache`          |
| `errors`        | `{}`          | `uiCache`          |
| `old`           | `{}`          | `uiCache`          |

This default table tells you a lot about the intended semantics:

* `undefined` means “not initialized yet”
* `null` means “explicitly no user”
* empty object/array values mean “initialized, but empty”

That distinction matters because routed `get(key, fallback)` only uses the fallback when the underlying value is exactly `undefined`.

```js
console.log(store.cache.get("user", "guest"));   // null, not "guest"
console.log(store.cache.get("missing", "guest")); // "guest"
```

---

# **6. Param Resolution: Store as a Route-Model Registry**

One of the most powerful parts of `Store.js` is its param system.

This module does not treat route params as just strings. It lets you register **named resolvers** that can:

* validate raw values
* load models or documents
* cache resolved results
* map route param aliases
* serialize objects back to route-safe values

---

## **Internal param data structures**

| Structure             | Type                  | Purpose                                 |
| --------------------- | --------------------- | --------------------------------------- |
| `store._params`       | `Map<string, entry>`  | canonical param name → resolver entry   |
| `store._paramAliases` | `Map<string, string>` | alias param name → canonical param name |

A canonical entry contains:

* `load`
* `where`
* `key`
* `cacheKey`
* `ttlMs`
* `cache`

---

## **The param lifecycle**

```text
register via store.param(...)
        |
        v
canonical name + aliases stored
        |
        +--> serializeParam(name, value)
        |       object -> entry.key() -> route-safe key
        |       or fallback to object self-serialization
        |
        +--> resolveParam(name, raw, ctx)
                alias -> canonical name
                validate with where
                compute cacheKey
                read cache if present
                otherwise load(...)
                optionally cache result
                return resolved model
```

---

## **Registration example**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

store.param(
  "doc",
  async (slug) => ({ slug, title: slug.toUpperCase() }),
  {
    alias: ["slug"],
    where: /^[a-z0-9-]+$/i,
    key: (doc) => doc.slug,
    cacheKey: (raw) => `doc:${raw}`,
    cache: "models",
  }
);
```

After that registration:

* `doc` is the canonical resolver name
* `slug` becomes an alias
* route generation can serialize a doc object through `key(doc)`
* resolution can validate and load by slug
* results can be cached in `store.models`

---

## **Reverse transform for URL generation**

`serializeParam(name, value)` exists so routers can accept objects instead of only raw strings.

The decision order is:

1. find a registered store param entry for the name or alias
2. if no entry exists, try model/object self-serialization:

   * `toRouteKey()`
   * `getRouteKey()`
   * `toParam(name)`
3. if an entry exists:

   * return primitives as-is
   * call `entry.key(value)` for objects when available
   * if serialization fails or returns nullish, give the router a chance to fall back

That means the store intentionally **does not claim every param**. It leaves room for router heuristics or model self-serialization.

---

## **Forward transform for request handling**

`resolveParam(name, raw, ctx)` performs the opposite direction:

1. resolve alias → canonical param name
2. throw if no resolver exists
3. if `raw` is an object and `entry.key` exists, reverse-transform it into a key
4. validate with `where`
5. build a cache key with `cacheKey`
6. read from configured cache if available
7. call `entry.load(key, ctx)` if cache miss
8. cache the loaded model when the target cache supports `set`
9. return the model

This is why the store can behave like a lightweight route-model-binding system.

---

## **Middleware bridge**

The middleware helper takes that same resolution flow and adapts it to an Express-like pipeline:

```js
const middleware = store.paramMiddleware("doc", "slug");
```

At runtime it:

* reads `req.params.slug`
* resolves the model through `store.resolveParam("doc", raw, { req, res, ...opts })`
* creates `req.models` if missing
* writes the result to `req.models.doc`
* writes the resolved model back into `req.params.slug`
* calls `next()`
* forwards errors with `next(e)`

---

## **Example: Route-model flow**

```js
store.param("doc", async (slug) => {
  return { slug, title: `Document: ${slug}` };
}, {
  alias: ["slug"],
  where: /^[a-z0-9-]+$/i,
  key: (doc) => doc.slug,
});

const doc = await store.resolveParam("slug", "getting-started");
console.log(doc.title); // "Document: getting-started"

const routeValue = store.serializeParam("slug", doc);
console.log(routeValue); // "getting-started"
```

---

# **7. Model Cache: Why It Exists Separately**

The `models` cache is separate from the main routed cache for a reason.

It is designed for data that is:

* app-wide
* not just UI/flash
* often fetched or derived from route params
* useful to reuse for a limited time

## **Built-in model cache defaults**

| Option       | Value            |
| ------------ | ---------------- |
| `maxSize`    | `500`            |
| `ttl`        | `10 * 60 * 1000` |
| `persist`    | `true`           |
| `persistKey` | `"app_models"`   |
| `broadcast`  | `true`           |

So by default, param resolution into `store.models` means:

* values can survive reloads
* values can travel across tabs
* entries expire after ten minutes unless the underlying cache updates them sooner

That is a strong architectural statement: route-bound data is treated as reusable application data, not just one-request scratch data.

---

# **8. Vault Lifecycle: Sensitive Data Is a Separate Domain**

The vault is intentionally not part of `store.cache`.

It has its own internal cache and its own persistence mechanism.

## **Vault flow**

```text
locked vault
   |
unlock(secret)
   |
   +--> if secret is CryptoKey, use directly
   |
   +--> else derive AES-GCM key via PBKDF2
   |
hydrate encrypted snapshot from idbPersistence("snapshot")
   |
subscribe to vault cache changes
   |
throttled saveNow() persists encrypted snapshot blob
```

---

## **What the vault stores**

The vault does **not** persist each key independently.

Instead, it serializes its internal cache and stores it as one encrypted snapshot under the persistence key:

```text
"snapshot"
```

That makes the vault mental model very different from `store.cache`:

* `store.cache` persists through `createCache()` behavior
* `store.vault` persists through `idbPersistence()` using a single encrypted snapshot blob

---

## **Vault unlock modes**

The vault accepts either:

* a passphrase
* an existing `CryptoKey`

If a passphrase is provided, the module derives an AES-GCM 256-bit key with PBKDF2.

Default KDF values:

| Option       | Default                 |
| ------------ | ----------------------- |
| `salt`       | `"rawnode-store-vault"` |
| `iterations` | `150000`                |
| `hash`       | `"SHA-256"`             |

---

## **What happens on unlock**

When `unlock(secret)` is called:

1. a crypto key is established
2. the encrypted snapshot is read from IndexedDB persistence
3. the snapshot is decrypted and hydrated into the vault’s in-memory cache
4. a subscription is attached so future changes trigger throttled persistence

If decryption fails:

* the vault logs a warning
* the in-memory vault cache is cleared
* the vault remains logically unlocked with the newly established key

That last point is important: a failed decrypt does **not** automatically relock the vault.

---

## **Locking vs wiping**

| Action                         | What it does                                                        |
| ------------------------------ | ------------------------------------------------------------------- |
| `lock({ clearMemory: true })`  | removes save subscription, clears crypto key, clears in-memory data |
| `lock({ clearMemory: false })` | removes save subscription, clears crypto key, keeps in-memory data  |
| `wipe()`                       | locks with memory clear, then clears persisted vault storage        |

---

## **Example: Vault lifecycle**

```js
await store.vault.unlock("correct horse battery staple");

store.vault.set("token", "abc123");
await store.vault.saveNow();

console.log(store.vault.isUnlocked()); // true
console.log(store.vault.get("token")); // "abc123"

store.vault.lock({ clearMemory: true });
console.log(store.vault.isUnlocked()); // false
console.log(store.vault.get("token")); // undefined
```

> **Warning**
> `lock({ clearMemory: false })` leaves decrypted data in memory. The vault is “locked” only in the sense that the crypto key is removed and automatic encrypted saves stop.

---

# **9. Remote Snapshot Sync: Whole-App HTTP Replication**

`enableRemotePersistence()` creates a `RemoteSnapshotSync` instance over **`appCache` only**.

That means remote sync does **not** include:

* `uiCache`
* `models`
* `vault`

---

## **Remote sync lifecycle**

```text
enableRemotePersistence(opts)
        |
        v
new RemoteSnapshotSync(appCache, opts)
        |
        +--> optional async pull on start
        +--> optional subscribe('*') for throttled push
        +--> optional interval-based push
```

---

## **Two operating modes**

### **Pull**

* performs `GET pullUrl`
* expects JSON snapshot data
* filters snapshot entries through `allow` / `deny`
* either:

  * hydrates snapshot when strategy is `"replace"`
  * or only fills missing local keys when strategy is `"merge"`

### **Push**

* serializes current `appCache`
* filters entries through `allow` / `deny`
* performs `PUT pushUrl` with JSON body

---

## **Concurrency guards**

The remote sync layer protects itself with two booleans:

* `_pulling`
* `_pushing`

So overlapping pulls or pushes are skipped rather than stacked.

---

## **Important semantic detail**

### **`merge` means “fill missing local keys only”**

It does **not** compare timestamps.
It does **not** merge nested objects.
It does **not** overwrite an existing local key.

If a key already exists locally, merge mode leaves it alone.

---

## **Example: Remote sync boot**

```js
store.enableRemotePersistence({
  pullUrl: "/api/store/snapshot",
  pushUrl: "/api/store/snapshot",
  pullOnStart: true,
  pushOnChange: true,
  pushThrottleMs: 1200,
  strategy: "merge",
});
```

This produces a non-blocking startup pattern:

* the app can render immediately
* remote pull happens in the background
* later changes are pushed with throttling

---

# **10. Live Sync: Realtime Cache Patches Over RawNode.Live**

`enableLiveSync()` is a completely different sync system.

Instead of snapshot GET/PUT over HTTP, it attaches the `appCache` to a RawNode.Live room and exchanges small patch events.

---

## **Live sync flow**

```text
enableLiveSync(opts)
        |
        v
attachLiveSyncedCache(appCache, ...)
        |
        +--> subscribe to local cache changes
        +--> emit patch events to room
        +--> listen for remote patch events
        +--> ignore self-originated events
        +--> apply remote set/delete/clear locally
```

---

## **Patch loop prevention**

The live-sync adapter creates a random `originId`.

Every outbound patch includes that `originId`, and every inbound patch from the same origin is ignored.

That is how echo loops are prevented.

---

## **Why this is separate from remote sync**

| Remote snapshot sync                                          | Live sync                                |
| ------------------------------------------------------------- | ---------------------------------------- |
| whole-snapshot oriented                                       | patch-event oriented                     |
| HTTP GET/PUT                                                  | RawNode.Live rooms                       |
| owned internally by `store._remote`                           | returned as a detachable external handle |
| can be reconfigured by re-calling `enableRemotePersistence()` | caller must hold the detach handle       |
| startup pull available                                        | no snapshot pull in this adapter         |

---

## **Example: Live sync**

```js
const liveHandle = store.enableLiveSync({
  room: "app",
  allowKeys: ["user", "theme"],
});

// later
liveHandle.detach();
```

> **Note**
> The store does **not** keep the returned live-sync handle internally. If you call `enableLiveSync()` multiple times, you are responsible for detaching old handles yourself.

---

# **11. The Signal Bridge: Why `$store.user()` Works**

`getAsSignals()` returns a `Proxy` around the store instance.

Its property lookup order is the key to understanding how it behaves.

## **Proxy lookup priority**

When you access `$store[prop]`, the proxy does this:

1. if `prop` is a symbol, return the real property directly
2. if `prop in target`, return the real property or a bound method
3. otherwise, return `store.cache.select(prop)`

That creates a hybrid object:

* methods still behave like methods
* unknown property names behave like per-key reactive selectors

---

## **Why it feels natural**

```js
const $store = store.getAsSignals();

$store.login({ id: 1, name: "Ada" }); // method call
console.log($store.user());           // signal-like getter
console.log($store.theme());          // signal-like getter
```

The module is effectively saying:

### **“Real API surface first. State keys second.”**

---

## **Name collisions matter**

Because real properties win before state keys, this will not work the way some developers expect:

```js
store.cache.set("login", "not-a-method");

const $store = store.getAsSignals();
console.log(typeof $store.login); // function, not a signal
```

If a state key has the same name as a real method or property, the real store member wins.

---

## **Example: Signal bridge in practice**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

const $store = store.getAsSignals();

store.cache.set("theme", "dark");
store.cache.set("errors", { email: ["Invalid"] });

console.log($store.theme());  // "dark"
console.log($store.errors()); // { email: ["Invalid"] }

$store.toggleTheme();
console.log($store.theme());  // "light"
```

---

# **12. Confirmed Internal Gotchas You Should Know**

This section is intentionally blunt. These are code-truth behaviors that shape how the module should be used.

---

## **Behavior Matrix**

| Status      | Topic                                                                                 | What the code does                                             |
| ----------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| ✅ Confirmed | `store` is a singleton created on import                                              | there is no factory export in this file                        |
| ✅ Confirmed | `store.cache` routes by key name                                                      | `notifications`, `errors`, `old` go to `uiCache` by default    |
| ✅ Confirmed | regular `serialize()` / `hydrate()` are app-only                                      | UI cache is excluded unless `serializeAll()` is used           |
| ✅ Confirmed | `enableRemotePersistence()` is internally managed                                     | it replaces and stops the previous remote sync instance        |
| ✅ Confirmed | `enableLiveSync()` is **not** internally managed                                      | it returns a handle, and repeated calls can stack listeners    |
| ✅ Confirmed | `paramMiddleware()` always replaces `req.params[paramField]` when `req.params` exists | there is no option flag to disable that replacement            |
| ✅ Confirmed | vault lock can keep plaintext in memory                                               | `clearMemory: false` removes the key but leaves cache contents |
| ✅ Confirmed | direct `appCache` / `uiCache` access bypasses routing policy                          | power users can violate the intended persistence boundary      |

---

## **Important code-truth mismatches**

### **1. Per-param `ttlMs` is not applied to built-in `createCache()` backends as written**

`store.param()` stores a `ttlMs` field.
`resolveParam()` later calls:

```js
cache.set(k, model, entry.ttlMs ? { ttlMs: entry.ttlMs } : undefined);
```

But the bundled `createCache().set()` reads `ttl`, not `ttlMs`.

### **What that means**

For built-in cache targets like `store.models` or `store.cache`, the per-param `ttlMs` override is **not currently wired through in the shape those caches expect**.

So the reliable mental model is:

* default cache TTL still applies
* custom cache objects may honor `{ ttlMs }` if they choose
* built-in `createCache()` instances do not consume that option name directly

---

### **2. `enableLiveSync()` passes `allow`, while the live-sync adapter reads `allowKeys`**

The store method computes:

```js
const allow = Array.isArray(opts.allow) ? opts.allow : ["user", "theme"];
```

and passes that into `attachLiveSyncedCache(...)`.

But the adapter checks `opts.allowKeys`.

### **Practical consequence**

The documented safe-default idea is clear, but the actual filter key expected by the dependency is different.

So the safest usage is:

```js
store.enableLiveSync({
  room: "app",
  allowKeys: ["user", "theme"],
});
```

not just:

```js
store.enableLiveSync({ allow: ["user", "theme"] });
```

---

### **3. Remote `"replace"` is not a destructive full replace**

The remote sync class says `"replace"` overwrites, but the implementation calls:

```js
this.cache.hydrate(filtered);
```

And the underlying cache hydrate path adds/overwrites entries from the snapshot without first clearing unrelated local keys.

### **Practical consequence**

`"replace"` behaves more like:

### **“hydrate snapshot entries over the current cache”**

not:

### **“clear local cache and exactly mirror the server”**

---

### **4. Startup migration cleanup is not a complete persistence migration strategy**

The constructor tries to delete old UI keys from `appCache` once:

```js
for (const k of this.uiKeys) {
  if (this.appCache.has(k)) this.appCache.del(k);
}
```

But the underlying persistent cache restore can happen asynchronously.

### **Practical consequence**

That cleanup is useful, but it should not be treated as a full migration framework for all older persisted states.

---

### **5. Direct access to `store.cache.app` can defeat the safety policy**

This is legal code:

```js
store.cache.app.set("errors", { leaked: true });
```

That bypasses routed UI handling and can place a UI key into the persistent app cache.

### **Practical consequence**

The routed cache is the policy layer.
The exposed internals are escape hatches.

Use them deliberately.

---

# **13. Performance Notes**

This chapter is about architecture, but performance already shows up in the design.

## **What the architecture optimizes for**

### **1. Fast startup**

The store does not block on remote pull or local persistence restore.

### **2. Bounded write bursts**

Vault saves and remote pushes are throttled.

### **3. Separation of churn**

High-churn UI keys stay out of durable persistence and cross-tab broadcast.

### **4. Reuse of resolved data**

Model results can be cached separately from generic app state.

---

## **What the architecture costs**

### **1. Import-time side effects**

Importing the module constructs multiple caches immediately.

### **2. Background timers**

Each `createCache()` instance brings along its underlying cache machinery, including interval-based sweeping.

### **3. Multiple state domains**

The mental model is richer than a plain object store, which means more policy to understand.

---

# **14. Security & Safety Notes for the Architecture**

### **Vault encryption protects at rest, not against XSS**

The file explicitly treats the vault as at-rest protection only.

### **Unlocked vault data is plaintext in memory**

That is true even before `saveNow()` runs.

### **Direct cache internals are powerful but sharp**

`store.cache.app`, `store.cache.ui`, and `store.uiKeys` are exposed for power users and devtools, but they let you bypass default policy boundaries.

### **Remote sync trusts your endpoints**

`RemoteSnapshotSync` assumes your server accepts and returns compatible snapshot JSON.
This file does not validate application-level schemas.

---

# **15. Summary**

`Store.js` is best understood as a **state router plus optional sync controller**.

Its internal architecture is built around one idea:

## **Different kinds of state deserve different lifetimes**

That idea becomes concrete through:

* `appCache` for durable application state
* `uiCache` for flash/UI state
* `models` for reusable TTL-cached lookups
* `vault` for encrypted-at-rest values
* remote snapshot sync for server-backed replication
* live sync for realtime patch propagation
* a param registry that turns route strings into resolved models and back again
* a signal proxy that makes the store pleasant to consume reactively

Once you understand those layers, the rest of the module becomes predictable.

The next chapter will move from architecture to hands-on usage and show the **smallest practical ways to use the store correctly**.

---

Reply: **“Begin Chapter 3”** to continue.

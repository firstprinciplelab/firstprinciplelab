# **RawNode Reactive — Store.js Documentation**

## **CHAPTER 14 — Reference Appendix**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This appendix is the compact reference layer for `resources/assets/js/reactive/core/Store.js`.

Use it when you need to quickly verify:

* exported API surface
* default state
* cache domains
* method signatures
* option names
* snapshot shapes
* param resolver shapes
* vault lifecycle
* remote sync defaults
* live sync option names
* event and warning names
* internal vs public surfaces
* known caveats from the provided source

This chapter does not introduce new behavior. It summarizes the module’s confirmed contract in lookup-friendly form.

---

# **2. Module Identity**

| Field                 | Value                                              |
| --------------------- | -------------------------------------------------- |
| Module name           | `RawNode Reactive Store`                           |
| Module path           | `resources/assets/js/reactive/core/Store.js`       |
| Public export count   | `1`                                                |
| Public export         | `store`                                            |
| Export form           | named ESM export                                   |
| Export statement      | `export const store = new GlobalStore();`          |
| Store construction    | singleton created immediately at module evaluation |
| Primary role          | application state coordinator                      |
| Primary dependency    | `createCache()`                                    |
| Advanced dependencies | `idbPersistence()`, `attachLiveSyncedCache()`      |

---

# **3. Public Export**

## **3.1 Export table**

| Export  | Type                             | Purpose                                                                                                        | Stable?     |
| ------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------- | ----------- |
| `store` | `GlobalStore` singleton instance | application-wide state, flash state, model cache, vault, param registry, remote sync, live sync, signal bridge | ✅ Confirmed |

---

## **3.2 Import form**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";
```

---

## **3.3 Singleton behavior**

```js
import { store as a } from "/resources/assets/js/reactive/core/Store.js";
import { store as b } from "/resources/assets/js/reactive/core/Store.js";

console.log(a === b); // true
```

---

# **4. Cache Domain Reference**

## **4.1 Domain table**

| Domain            | Property                  | Created by            | Persisted?                  | Broadcast?                     | Default max size |      Default TTL |
| ----------------- | ------------------------- | --------------------- | --------------------------- | ------------------------------ | ---------------: | ---------------: |
| App cache         | `store.appCache`          | `createCache()`       | Yes                         | Yes                            |            `500` |              `0` |
| UI cache          | `store.uiCache`           | `createCache()`       | No                          | No                             |            `500` |              `0` |
| Routed cache      | `store.cache`             | `createRoutedCache()` | app-only snapshot           | app-only through backing cache |        delegated |        delegated |
| Model cache       | `store.models`            | `createCache()`       | Yes                         | Yes                            |            `500` | `10 * 60 * 1000` |
| Vault cache       | `store.vault.cache`       | `createCache()`       | No direct cache persistence | No                             |            `200` |              `0` |
| Vault persistence | internal `store.vault._p` | `idbPersistence()`    | encrypted snapshot          | driver-level channel           |              N/A |              N/A |

---

## **4.2 Default cache configuration**

### **`store.appCache`**

```js
createCache({
  maxSize: 500,
  ttl: 0,
  persist: true,
  persistKey: "app_state",
  broadcast: true,
});
```

### **`store.uiCache`**

```js
createCache({
  maxSize: 500,
  ttl: 0,
  persist: false,
  broadcast: false,
});
```

### **`store.models`**

```js
createCache({
  maxSize: 500,
  ttl: 10 * 60 * 1000,
  persist: true,
  persistKey: "app_models",
  broadcast: true,
});
```

### **`store.vault.cache`**

```js
createCache({
  maxSize: 200,
  ttl: 0,
  persist: false,
  broadcast: false,
});
```

---

# **5. Routed Cache Reference**

`store.cache` is a facade over `store.appCache` and `store.uiCache`.

## **5.1 Default UI-routed keys**

| Key             | Destination | Persisted? | Broadcast? |
| --------------- | ----------- | ---------- | ---------- |
| `notifications` | `uiCache`   | No         | No         |
| `errors`        | `uiCache`   | No         | No         |
| `old`           | `uiCache`   | No         | No         |

---

## **5.2 Routing rule**

```js
const isUiKey = (key) =>
  typeof key !== "symbol" && uiKeys.has(String(key));
```

| Key type / value                         | Destination |
| ---------------------------------------- | ----------- |
| key is a symbol                          | `appCache`  |
| stringified key exists in `store.uiKeys` | `uiCache`   |
| anything else                            | `appCache`  |

---

## **5.3 Routed cache method table**

| Method         | Signature                              | Target behavior               | Return value                                |
| -------------- | -------------------------------------- | ----------------------------- | ------------------------------------------- |
| `get`          | `store.cache.get(key, fallback?)`      | reads routed cache            | value or fallback when value is `undefined` |
| `set`          | `store.cache.set(key, value, opts?)`   | writes routed cache           | the stored `value`                          |
| `del`          | `store.cache.del(key)`                 | deletes from routed cache     | delegated delete result                     |
| `has`          | `store.cache.has(key)`                 | checks routed cache           | delegated existence result                  |
| `select`       | `store.cache.select(key)`              | creates routed selector       | delegated selector                          |
| `subscribe`    | `store.cache.subscribe(pattern, fn)`   | subscribes to app + UI caches | unsubscribe function                        |
| `clear`        | `store.cache.clear()`                  | clears app + UI caches        | `undefined`                                 |
| `serialize`    | `store.cache.serialize(opts?)`         | serializes app cache only     | app snapshot                                |
| `hydrate`      | `store.cache.hydrate(snapshot, opts?)` | hydrates app cache only       | delegated hydrate result                    |
| `serializeAll` | `store.cache.serializeAll()`           | serializes app + UI caches    | `{ app, ui }`                               |

---

## **5.4 Snapshot distinction**

```js
store.cache.serialize();
// app cache only
```

```js
store.cache.serializeAll();
// { app: appCache.serialize(), ui: uiCache.serialize() }
```

---

# **6. Default State Reference**

## **6.1 Seeded default values**

These are set only when the key is currently `undefined`.

| Key             | Default value | Routed destination |
| --------------- | ------------- | ------------------ |
| `user`          | `null`        | `appCache`         |
| `theme`         | `"light"`     | `appCache`         |
| `notifications` | `[]`          | `uiCache`          |
| `errors`        | `{}`          | `uiCache`          |
| `old`           | `{}`          | `uiCache`          |

---

## **6.2 Default state snapshot example**

On a clean boot, conceptually:

```js
{
  user: null,
  theme: "light",
  notifications: [],
  errors: {},
  old: {}
}
```

But only `user` and `theme` belong to the normal app snapshot.

---

# **7. Core Method Cheat Sheet**

## **7.1 Flash methods**

| Method        | Signature                       | Effect                          |
| ------------- | ------------------------------- | ------------------------------- |
| `setErrors`   | `store.setErrors(errors = {})`  | sets `errors`                   |
| `setOldInput` | `store.setOldInput(input = {})` | sets `old`                      |
| `clearFlash`  | `store.clearFlash()`            | sets `errors` and `old` to `{}` |

---

## **7.2 Auth, theme, and notification methods**

| Method            | Signature                        | Effect                                                           |
| ----------------- | -------------------------------- | ---------------------------------------------------------------- |
| `login`           | `store.login(userData)`          | sets `user`; adds welcome notification if `userData.name` exists |
| `logout`          | `store.logout()`                 | sets `user` to `null`; adds logout notification                  |
| `toggleTheme`     | `store.toggleTheme()`            | toggles `"light"` ↔ `"dark"`                                     |
| `addNotification` | `store.addNotification(message)` | appends note and removes it after `3000 ms`                      |

---

## **7.3 Signal bridge**

| Method         | Signature              | Effect                                                                       |
| -------------- | ---------------------- | ---------------------------------------------------------------------------- |
| `getAsSignals` | `store.getAsSignals()` | returns a `Proxy` where unknown properties become `store.cache.select(prop)` |

---

# **8. Notification Reference**

## **8.1 Notification object shape**

```js
{
  id: Date.now(),
  text: message
}
```

---

## **8.2 Notification lifecycle**

```text
store.addNotification(message)
        |
        v
read current notifications array
        |
        v
append { id: Date.now(), text: message }
        |
        v
write notifications through routed cache
        |
        v
after 3000 ms, remove matching id
```

---

## **8.3 Fixed notification behavior**

| Behavior                        | Value               |
| ------------------------------- | ------------------- |
| ID source                       | `Date.now()`        |
| text field                      | `message` as passed |
| auto-remove delay               | `3000 ms`           |
| destination                     | `uiCache`           |
| persisted?                      | No                  |
| broadcast?                      | No                  |
| custom timeout option?          | No                  |
| built-in manual dismiss method? | No                  |

---

# **9. Param API Reference**

## **9.1 Param method table**

| Method            | Signature                                                             | Purpose                                                       |
| ----------------- | --------------------------------------------------------------------- | ------------------------------------------------------------- |
| `param`           | `store.param(name, loader, opts = {})`                                | register resolver                                             |
| `getParam`        | `store.getParam(name)`                                                | retrieve registered resolver entry by canonical name or alias |
| `serializeParam`  | `store.serializeParam(name, value)`                                   | object/value → route-safe value                               |
| `resolveParam`    | `await store.resolveParam(name, raw, ctx = {})`                       | raw param → loaded model                                      |
| `paramMiddleware` | `store.paramMiddleware(paramName, paramField = paramName, opts = {})` | Express-ish resolver middleware                               |

---

## **9.2 Param registration options**

| Option        | Type                                         |                               Default | Meaning                               |
| ------------- | -------------------------------------------- | ------------------------------------: | ------------------------------------- |
| `cache`       | `"models"` | `"cache"` | custom cache object |                            `"models"` | cache used for hit checks and storage |
| `ttlMs`       | number                                       |                           `undefined` | intended per-entry TTL override       |
| `where`       | `RegExp` | function                          |                           `undefined` | constraint before loading             |
| `key`         | function                                     |                                `null` | reverse serializer for model objects  |
| `cacheKey`    | function                                     | ``(raw) => `${name}:${String(raw)}``` | cache key builder                     |
| `aliases`     | string | string[]                            |                                  none | highest-precedence alias field        |
| `alias`       | string | string[]                            |                                  none | alias synonym                         |
| `routeParams` | string | string[]                            |                                  none | alias synonym                         |
| `routeParam`  | string | string[]                            |                                  none | alias synonym                         |
| `param`       | string | string[]                            |                                  none | alias synonym                         |
| `params`      | string | string[]                            |                                  none | alias synonym                         |
| `field`       | string | string[]                            |                                  none | alias synonym                         |

---

## **9.3 Alias precedence**

```js
opts.aliases
  ?? opts.alias
  ?? opts.routeParams
  ?? opts.routeParam
  ?? opts.param
  ?? opts.params
  ?? opts.field
```

Only the first defined source is used.

---

## **9.4 Registered param entry shape**

```js
{
  load,
  where,
  key,
  cacheKey,
  ttlMs,
  cache
}
```

---

## **9.5 Param cache contract**

A custom param cache should provide:

```js
{
  has(key) {},
  get(key) {},
  set(key, value, opts) {}
}
```

The store calls those methods synchronously.

---

## **9.6 Param resolution flow**

```text
resolveParam(name, raw, ctx)
        |
        v
resolve alias -> canonical name
        |
        v
find registered entry
        |
        v
if raw is object and entry.key exists:
  key = entry.key(raw)
        |
        v
validate with where
        |
        v
cacheKey = entry.cacheKey(key)
        |
        v
if cache.has(cacheKey):
  return cache.get(cacheKey)
        |
        v
model = await entry.load(key, ctx)
        |
        v
cache.set(cacheKey, model, ttl opts if present)
        |
        v
return model
```

---

## **9.7 Param serialization flow**

```text
serializeParam(name, value)
        |
        v
find registered entry by name or alias
        |
        +-- no entry:
        |     try value.toRouteKey()
        |     try value.getRouteKey()
        |     try value.toParam(name)
        |     else return undefined
        |
        +-- entry exists:
              null/undefined -> return as-is
              string/number/boolean -> return as-is
              object + entry.key -> return entry.key(value)
              no key -> return undefined
```

---

## **9.8 Param error messages**

| Condition                               | Error message                                           |
| --------------------------------------- | ------------------------------------------------------- |
| empty name in `param()`                 | `store.param(name, ...) requires a name`                |
| invalid loader in `param()`             | `store.param('${n}', loader) loader must be a function` |
| empty resolved name in `resolveParam()` | `Invalid param name`                                    |
| missing resolver in `resolveParam()`    | `No param resolver registered for '${n}'`               |
| failed constraint in `resolveParam()`   | `Param '${n}' failed constraint`                        |

---

# **10. Vault Reference**

## **10.1 Vault default configuration**

| Field                 | Default                 |
| --------------------- | ----------------------- |
| `key`                 | `"app_vault"`           |
| `throttleMs`          | `350`                   |
| `channel`             | `"app_vault:bc"`        |
| `maxSize`             | `200`                   |
| KDF salt              | `"rawnode-store-vault"` |
| KDF iterations        | `150000`                |
| KDF hash              | `"SHA-256"`             |
| derived key algorithm | AES-GCM                 |
| derived key length    | `256`                   |
| persisted record key  | `"snapshot"`            |
| payload compression   | `true`                  |
| payload encryption    | `true`                  |

---

## **10.2 Vault method table**

| Method       | Signature                                       | Return value           | Purpose                                     |
| ------------ | ----------------------------------------------- | ---------------------- | ------------------------------------------- |
| `isUnlocked` | `store.vault.isUnlocked()`                      | boolean                | whether crypto key is present               |
| `unlock`     | `await store.vault.unlock(secret)`              | `true`                 | establish crypto key and hydrate snapshot   |
| `lock`       | `store.vault.lock({ clearMemory = true } = {})` | `undefined`            | remove key and optionally clear memory      |
| `wipe`       | `await store.vault.wipe()`                      | promise                | lock, clear memory, clear persisted storage |
| `saveNow`    | `await store.vault.saveNow()`                   | `true` or `false`      | persist encrypted snapshot if unlocked      |
| `get`        | `store.vault.get(k, fb?)`                       | delegated cache result | read vault cache                            |
| `set`        | `store.vault.set(k, v, opts?)`                  | delegated cache result | write vault cache                           |
| `has`        | `store.vault.has(k)`                            | delegated cache result | existence check                             |
| `select`     | `store.vault.select(k)`                         | selector               | reactive vault key access                   |

---

## **10.3 Vault lifecycle**

```text
locked
  |
  | unlock(secret)
  v
unlocked with crypto key
  |
  | hydrate encrypted "snapshot" if available
  v
decrypted values in memory
  |
  | cache changes
  v
throttled saveNow()
  |
  | lock()
  v
locked again
```

---

## **10.4 Vault safety summary**

| Question                                                      | Answer |
| ------------------------------------------------------------- | ------ |
| Does vault protect persisted data at rest?                    | Yes    |
| Does vault protect against XSS?                               | No     |
| Are decrypted values kept in memory while unlocked?           | Yes    |
| Does `lock()` clear memory by default?                        | Yes    |
| Does `lock({ clearMemory: false })` keep plaintext in memory? | Yes    |
| Does `wipe()` remove persisted vault storage?                 | Yes    |
| Does normal `store.cache.serialize()` include vault data?     | No     |
| Does remote sync include vault data?                          | No     |
| Does live sync include vault data?                            | No     |

---

# **11. Remote Snapshot Reference**

## **11.1 Remote method table**

| Method                     | Signature                                  | Return value    | Purpose                    |
| -------------------------- | ------------------------------------------ | --------------- | -------------------------- |
| `enableRemotePersistence`  | `store.enableRemotePersistence(opts = {})` | `store`         | create/start remote sync   |
| `disableRemotePersistence` | `store.disableRemotePersistence()`         | `undefined`     | stop and clear remote sync |
| `pullRemoteSnapshot`       | `await store.pullRemoteSnapshot()`         | promise boolean | manual GET snapshot        |
| `pushRemoteSnapshot`       | `await store.pushRemoteSnapshot()`         | promise boolean | manual PUT snapshot        |

---

## **11.2 Remote options table**

| Option           | Type                    |                 Default | Meaning                                 |
| ---------------- | ----------------------- | ----------------------: | --------------------------------------- |
| `pullUrl`        | string                  | `"/api/store/snapshot"` | GET endpoint                            |
| `pushUrl`        | string                  |       same as `pullUrl` | PUT endpoint                            |
| `pullOnStart`    | boolean                 |                  `true` | pull when started                       |
| `pushOnChange`   | boolean                 |                  `true` | push after cache changes                |
| `pushThrottleMs` | number                  |                  `1200` | throttled push delay                    |
| `pushIntervalMs` | number                  |                     `0` | periodic push interval; disabled at `0` |
| `allow`          | array | null            |                  `null` | allow-list for keys                     |
| `deny`           | array                   |     `["errors", "old"]` | deny-list for keys                      |
| `strategy`       | `"merge"` | `"replace"` |               `"merge"` | pull application strategy               |
| `headers`        | object | function       |                    `{}` | extra request headers                   |
| `credentials`    | string                  |         `"same-origin"` | fetch credentials mode                  |

---

## **11.3 Remote request shapes**

### **Pull**

```js
fetch(pullUrl, {
  method: "GET",
  credentials,
  headers: {
    Accept: "application/json",
    ...headers(),
  },
});
```

### **Push**

```js
fetch(pushUrl, {
  method: "PUT",
  credentials,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
    ...headers(),
  },
  body: JSON.stringify(snapshot),
});
```

---

## **11.4 Remote strategy reference**

| Strategy    | Actual behavior                         |
| ----------- | --------------------------------------- |
| `"merge"`   | only sets keys that are missing locally |
| `"replace"` | calls `cache.hydrate(filtered)`         |

> **Important**
> `"replace"` does not clear unrelated local keys before hydrating.

---

## **11.5 Remote sync target**

Remote persistence always wraps:

```js
store.appCache
```

It does not target:

* `store.uiCache`
* `store.cache` as a full routed pair
* `store.models`
* `store.vault`

---

# **12. Live Sync Reference**

## **12.1 Live method table**

| Method           | Signature                         | Return value     | Purpose                               |
| ---------------- | --------------------------------- | ---------------- | ------------------------------------- |
| `enableLiveSync` | `store.enableLiveSync(opts = {})` | live-sync handle | attach app cache to RawNode.Live room |
| `handle.detach`  | `handle.detach()`                 | `undefined`      | detach listeners                      |

---

## **12.2 Store wrapper options**

| Option       | Read by `store.enableLiveSync()`? |             Default | Notes                        |
| ------------ | --------------------------------- | ------------------: | ---------------------------- |
| `room`       | Yes                               |             `"app"` | forwarded to dependency      |
| `allow`      | Yes                               | `["user", "theme"]` | computed by wrapper          |
| other fields | forwarded                         |                 N/A | passed through to dependency |

---

## **12.3 Dependency-recognized options**

| Option      | Type     |           Default | Meaning           |
| ----------- | -------- | ----------------: | ----------------- |
| `room`      | string   | `"state:default"` | RawNode.Live room |
| `event`     | string   |  `"cache:update"` | room event name   |
| `allowKeys` | string[] |            `null` | allow-list        |
| `denyKeys`  | string[] |            `null` | deny-list         |

---

## **12.4 Recommended live-sync filtering**

```js
const live = store.enableLiveSync({
  room: "preferences",
  allowKeys: ["theme"],
});
```

---

## **12.5 Live sync target**

Live sync always attaches:

```js
store.appCache
```

It does not attach:

* `store.uiCache`
* `store.models`
* `store.vault`

---

# **13. Signal Bridge Reference**

## **13.1 `getAsSignals()` proxy lookup order**

```text
getAsSignals()
  |
  v
Proxy get(target, prop)
  |
  +-- symbol?
  |     return target[prop]
  |
  +-- prop in target?
  |     return real property or bound method
  |
  +-- otherwise:
        return store.cache.select(prop)
```

---

## **13.2 Example**

```js
const $store = store.getAsSignals();

$store.login({ id: 1, name: "Ada" });

console.log($store.user());
console.log($store.theme());
```

---

## **13.3 Collision rule**

Real store members win over state keys.

```js
store.cache.set("logout", "state value");

const $store = store.getAsSignals();

console.log(typeof $store.logout); // "function"
```

---

# **14. Event and Warning Reference**

`Store.js` does not dispatch DOM events or custom browser events itself.

It does, however, interact with cache subscriptions and emits console warnings.

---

## **14.1 Store-level console warnings**

| Prefix / message                                                       | Source                | Meaning                                  |
| ---------------------------------------------------------------------- | --------------------- | ---------------------------------------- |
| `[Store] Throttled fn error:`                                          | internal `throttle()` | throttled callback threw synchronously   |
| `[Vault] saveNow failed:`                                              | vault throttled save  | automatic vault save failed              |
| `[Vault] Failed to decrypt snapshot. The passphrase/key may be wrong.` | vault unlock          | encrypted snapshot could not be restored |
| `[RemoteSnapshot] push failed:`                                        | remote push-on-change | throttled remote push failed             |
| `[RemoteSnapshot] pull failed:`                                        | remote startup pull   | remote startup pull failed               |
| `[RemoteSnapshot] interval push failed:`                               | remote interval push  | periodic push failed                     |
| `[Store] serializeParam('${name}') failed:`                            | param serialization   | registered `key()` threw                 |

---

## **14.2 Live-sync warning**

| Message                                                                | Meaning                                                                |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `[live-sync-cache] RawNode.Live is not available; live sync disabled.` | `enableLiveSync()` was called without `globalThis.RawNode.Live.room()` |

---

## **14.3 Cache subscription event types**

The routed cache delegates subscriptions to the underlying caches.

Common event types from the bundled cache layer may include:

| Event type   | Meaning                         |
| ------------ | ------------------------------- |
| `set`        | new key was set                 |
| `update`     | existing key was updated        |
| `delete`     | key was deleted                 |
| `revalidate` | key was marked for revalidation |
| `miss`       | cache miss was observed         |

> **Note**
> These events come from the underlying cache implementation, not from `Store.js` itself.

---

# **15. Lifecycle Reference**

## **15.1 Store lifecycle**

```text
module import
  |
  v
new GlobalStore()
  |
  v
create appCache
create uiCache
create routed cache
create models cache
create vault
create param maps
_remote = null
ensure defaults
  |
  v
store ready
```

---

## **15.2 Remote lifecycle**

```text
enableRemotePersistence(opts)
  |
  v
stop existing remote sync if present
  |
  v
new RemoteSnapshotSync(appCache, opts)
  |
  v
start()
  |
  +-- optional async pull
  +-- optional subscribe('*') for push-on-change
  +-- optional interval push
```

---

## **15.3 Live sync lifecycle**

```text
enableLiveSync(opts)
  |
  v
attachLiveSyncedCache(appCache, opts)
  |
  v
return { detach() }
```

The store does not retain this handle.

---

## **15.4 Vault lifecycle**

```text
new EncryptedVault()
  |
  v
locked
  |
  v
unlock(secret)
  |
  v
hydrate encrypted snapshot
  |
  v
subscribe to cache changes
  |
  v
save throttled or saveNow()
  |
  v
lock() or wipe()
```

---

## **15.5 Notification lifecycle**

```text
addNotification(message)
  |
  v
append note
  |
  v
setTimeout(..., 3000)
  |
  v
filter note out by id
```

---

# **16. State Shape Snapshots**

## **16.1 Normal app snapshot**

`store.cache.serialize()` returns the app-cache snapshot only.

Shape:

```js
{
  v: 1,
  entries: [
    [key, value, meta]
  ]
}
```

Example:

```js
{
  v: 1,
  entries: [
    ["user", null, {}],
    ["theme", "light", {}]
  ]
}
```

---

## **16.2 Full routed debug snapshot**

`store.cache.serializeAll()` returns:

```js
{
  app: {
    v: 1,
    entries: [
      ["user", null, {}],
      ["theme", "light", {}]
    ]
  },
  ui: {
    v: 1,
    entries: [
      ["notifications", [], {}],
      ["errors", {}, {}],
      ["old", {}, {}]
    ]
  }
}
```

---

## **16.3 Vault snapshot**

The vault persists the serialized vault cache under:

```js
"snapshot"
```

Conceptually:

```js
{
  v: 1,
  entries: [
    ["token", "abc123", {}]
  ]
}
```

The persisted payload is handled by `idbPersistence()` with encryption enabled.

---

## **16.4 Remote snapshot**

Remote sync pushes the app snapshot after filtering:

```js
{
  v: 1,
  entries: [
    ["user", { "id": 1, "name": "Ada" }, {}],
    ["theme", "dark", {}]
  ]
}
```

---

# **17. Internal Helper Reference**

These names exist inside the file but are not exported.

| Name                              | Kind           | Purpose                               | Public?                                |
| --------------------------------- | -------------- | ------------------------------------- | -------------------------------------- |
| `DEFAULT_UI_KEYS`                 | `Set`          | built-in UI key list                  | No                                     |
| `createRoutedCache()`             | function       | builds routed cache facade            | No                                     |
| `isBrowser()`                     | function       | checks `window` + `document`          | No                                     |
| `clampInt()`                      | function       | numeric integer fallback helper       | No                                     |
| `sleep()`                         | function       | promise delay helper                  | No; also unused in provided `Store.js` |
| `throttle()`                      | function       | schedules delayed coalesced calls     | No                                     |
| `hasSubtleCrypto()`               | function       | checks browser WebCrypto availability | No                                     |
| `deriveAesGcmKeyFromPassphrase()` | async function | PBKDF2 → AES-GCM key derivation       | No                                     |
| `EncryptedVault`                  | class          | vault implementation                  | No                                     |
| `RemoteSnapshotSync`              | class          | remote sync implementation            | No                                     |
| `GlobalStore`                     | class          | singleton implementation              | No                                     |

---

# **18. Internal Store Fields**

These are reachable on `store`, but should be treated as internal unless you are debugging.

| Field                 | Type                         | Purpose                           |
| --------------------- | ---------------------------- | --------------------------------- |
| `_params`             | `Map<string, entry>`         | canonical param resolver registry |
| `_paramAliases`       | `Map<string, string>`        | alias → canonical param name      |
| `_remote`             | `RemoteSnapshotSync \| null` | active remote sync instance       |
| `_ensureDefaults()`   | method                       | seeds initial defaults            |
| `_resolveParamName()` | method                       | resolves aliases                  |

---

# **19. Public vs Power-User Surface**

## **19.1 Use freely**

| Surface                   | Why                     |
| ------------------------- | ----------------------- |
| `store.cache`             | intended main state API |
| `store.login()`           | app helper              |
| `store.logout()`          | app helper              |
| `store.toggleTheme()`     | app helper              |
| `store.setErrors()`       | flash helper            |
| `store.setOldInput()`     | flash helper            |
| `store.clearFlash()`      | flash helper            |
| `store.addNotification()` | UI helper               |
| `store.getAsSignals()`    | reactive bridge         |
| `store.param()`           | intended advanced API   |
| `store.resolveParam()`    | intended advanced API   |
| `store.serializeParam()`  | intended advanced API   |
| `store.vault` methods     | intended advanced API   |
| remote sync methods       | intended advanced API   |
| `store.enableLiveSync()`  | intended advanced API   |

---

## **19.2 Use carefully**

| Surface             | Risk                                                        |
| ------------------- | ----------------------------------------------------------- |
| `store.appCache`    | can bypass UI routing and persist unsafe keys               |
| `store.uiCache`     | can bypass normal app-state flow                            |
| `store.models`      | separate persistent/broadcast cache domain                  |
| `store.uiKeys`      | changes future routing but does not migrate existing values |
| `store.cache.app`   | raw app cache escape hatch                                  |
| `store.cache.ui`    | raw UI cache escape hatch                                   |
| `store.vault.cache` | exposes decrypted vault values while unlocked               |

---

## **19.3 Avoid in app logic**

| Surface                     | Reason                        |
| --------------------------- | ----------------------------- |
| `store._params`             | internal registry             |
| `store._paramAliases`       | internal alias map            |
| `store._remote`             | internal remote sync instance |
| `store._ensureDefaults()`   | constructor helper            |
| `store._resolveParamName()` | internal helper               |

---

# **20. Compatibility Quick Reference**

| Feature                 | Required capability                                          |
| ----------------------- | ------------------------------------------------------------ |
| ESM import              | native ES modules or bundler                                 |
| routed cache            | `createCache()` dependency                                   |
| signal bridge           | `Proxy` and cache selectors                                  |
| notifications           | `setTimeout`                                                 |
| vault passphrase unlock | browser `window`, `document`, `crypto.subtle`, `TextEncoder` |
| vault direct key unlock | `CryptoKey` global                                           |
| vault persistence       | `idbPersistence()` capabilities                              |
| remote sync             | `fetch`                                                      |
| live sync               | `globalThis.RawNode.Live.room()`                             |
| param middleware        | Express-like `req`, `res`, `next`                            |

---

# **21. Known Caveats and Verification Items**

These are not speculation. They are important details visible from the provided code and dependencies.

## **21.1 Cache `.has()` compatibility**

`Store.js` expects cache-like objects to expose:

```js
has(key)
```

This is used by:

* routed cache `.has()`
* constructor cleanup
* param resolution cache hits
* remote merge strategy
* vault `.has()`

Verify that your deployed `createCache()` version exposes `.has()`.

---

## **21.2 Param `ttlMs` naming**

`store.param()` accepts:

```js
ttlMs
```

and `resolveParam()` forwards:

```js
{ ttlMs: entry.ttlMs }
```

The visible cache dependency uses `ttl` for per-write TTL.

If exact per-param TTL behavior matters, verify it or use a custom cache.

---

## **21.3 Live sync filter naming**

`store.enableLiveSync()` computes an `allow` option, but `attachLiveSyncedCache()` reads:

```js
allowKeys
denyKeys
```

Prefer:

```js
store.enableLiveSync({
  allowKeys: ["theme"],
});
```

---

## **21.4 Remote `"replace"` is not destructive**

Remote strategy `"replace"` calls:

```js
cache.hydrate(filtered);
```

It does not clear unrelated local keys.

---

## **21.5 `serializeAll()` has no `hydrateAll()` pair**

Manual restore requires:

```js
store.appCache.hydrate(full.app);
store.uiCache.hydrate(full.ui);
```

---

## **21.6 Vault `get(k, fallback)` is not equivalent to routed cache fallback**

`store.cache.get(key, fallback)` implements fallback logic itself.

`store.vault.get(k, fb)` delegates to the raw cache.

Use manual fallback for vault values:

```js
const v = store.vault.get("token");
const token = v === undefined ? null : v;
```

---

# **22. Compact API Index**

## **22.1 Core state**

```js
store.cache.get(key, fallback);
store.cache.set(key, value, opts);
store.cache.del(key);
store.cache.has(key);
store.cache.select(key);
store.cache.subscribe(pattern, fn);
store.cache.clear();
store.cache.serialize(opts);
store.cache.hydrate(snapshot, opts);
store.cache.serializeAll();
```

---

## **22.2 Flash state**

```js
store.setErrors(errors);
store.setOldInput(input);
store.clearFlash();
```

---

## **22.3 App helpers**

```js
store.login(userData);
store.logout();
store.toggleTheme();
store.addNotification(message);
```

---

## **22.4 Signals**

```js
const $store = store.getAsSignals();

$store.user();
$store.theme();
$store.errors();

$store.login({ id: 1, name: "Ada" });
```

---

## **22.5 Params**

```js
store.param(name, loader, opts);
store.getParam(name);
store.serializeParam(name, value);
await store.resolveParam(name, raw, ctx);
store.paramMiddleware(paramName, paramField, opts);
```

---

## **22.6 Vault**

```js
store.vault.isUnlocked();
await store.vault.unlock(secret);
store.vault.lock({ clearMemory: true });
await store.vault.wipe();
await store.vault.saveNow();

store.vault.get(key);
store.vault.set(key, value);
store.vault.has(key);
store.vault.select(key);
```

---

## **22.7 Remote sync**

```js
store.enableRemotePersistence(opts);
store.disableRemotePersistence();
await store.pullRemoteSnapshot();
await store.pushRemoteSnapshot();
```

---

## **22.8 Live sync**

```js
const live = store.enableLiveSync(opts);
live.detach();
```

---

# **23. Glossary**

| Term                   | Meaning                                                                             |
| ---------------------- | ----------------------------------------------------------------------------------- |
| **App cache**          | Persistent, broadcast-enabled cache for durable state                               |
| **UI cache**           | Non-persistent, non-broadcast cache for flash and display-only state                |
| **Routed cache**       | `store.cache`, a facade that routes keys to app or UI cache                         |
| **UI key**             | A key listed in `store.uiKeys`, routed to `uiCache`                                 |
| **Flash state**        | Temporary state such as validation errors or old input                              |
| **Model cache**        | `store.models`, a persistent TTL cache for model-like data                          |
| **Vault**              | Encrypted-at-rest storage domain with explicit unlock/lock                          |
| **At-rest encryption** | Protection for persisted data when not actively decrypted in memory                 |
| **Param resolver**     | Registered loader/validator for route parameter values                              |
| **Alias**              | Route param name mapped to a canonical param resolver name                          |
| **Route key**          | Primitive value used to represent a model in URLs                                   |
| **Remote snapshot**    | HTTP GET/PUT JSON snapshot of app cache state                                       |
| **Live sync**          | RawNode.Live patch-based cache synchronization                                      |
| **Hydrate**            | Load a snapshot into a cache                                                        |
| **Serialize**          | Convert cache entries into a snapshot object                                        |
| **Selector**           | Reactive accessor returned by `cache.select(key)`                                   |
| **Power-user surface** | Reachable property intended for debugging or advanced usage, not ordinary app logic |

---

# **24. Minimal Production Checklist**

Use this before shipping a feature built on `Store.js`.

## **24.1 State placement**

* Ordinary durable state uses `store.cache`.
* Flash state uses `setErrors()`, `setOldInput()`, and `clearFlash()`.
* Custom transient UI keys are added to `store.uiKeys` before first write.
* Sensitive persisted values use `store.vault`, not `store.cache`.
* Route-loaded data uses `store.models` or a custom param cache.

---

## **24.2 Sync**

* Remote sync uses an explicit `allow` list.
* Live sync uses explicit `allowKeys`.
* Live sync handles are stored and detached.
* Vault data is not synced remotely or live.
* UI-only state is not expected in remote snapshots.

---

## **24.3 Security**

* No secrets in `appCache`.
* No secrets in `models`.
* No vault contents in logs.
* Vault is locked with `clearMemory: true` on sensitive exits.
* Server endpoints validate remote snapshot keys and shapes.
* Param loaders validate user-controlled params with `where`.

---

## **24.4 Debugging**

* Inspect routing with `store.cache.isUiKey(key)`.
* Inspect domains separately with `appCache`, `uiCache`, and `models`.
* Use `serializeAll()` only for debug/migration.
* Treat underscore-prefixed properties as internal diagnostics only.

---

# **25. Final Summary**

`Store.js` is a single exported store with a layered state model.

Its central promise is:

## **one public application store, multiple state lifetimes**

It gives you:

* persistent app state
* transient UI state
* model-like param resolution
* TTL-backed model caching
* encrypted-at-rest vault state
* optional remote snapshot persistence
* optional RawNode.Live patch sync
* signal-style access for templates and components

Its safest and most productive usage pattern is to keep each state domain narrow:

```text
durable app state      -> store.cache / appCache
flash + UI state       -> store.cache / uiCache via uiKeys
route-loaded models    -> store.models or custom param cache
sensitive local data   -> store.vault
server continuity      -> remote snapshot sync with allow list
realtime preferences   -> live sync with allowKeys
```

Used this way, `Store.js` becomes more than a global object. It becomes a disciplined state boundary for RawNode Reactive applications.

---

**End of `RawNode Reactive — Store.js` documentation.**

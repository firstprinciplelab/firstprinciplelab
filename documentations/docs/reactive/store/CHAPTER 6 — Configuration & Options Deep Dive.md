# **RawNode Reactive — Store.js Documentation**

## **CHAPTER 6 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter answers a deceptively important question:

## **How is `Store.js` actually configured?**

The answer is more nuanced than “pass an options object.”

`Store.js` does **not** export a `createStore(opts)` factory. The module exports a **prebuilt singleton**:

```js
export const store = new GlobalStore();
```

That means configuration happens in **three different ways**, not one:

1. **Hard-coded constructor defaults** inside `Store.js`
2. **Runtime feature options** passed to methods like `param()`, `enableRemotePersistence()`, and `enableLiveSync()`
3. **Mutable public surfaces** such as `store.uiKeys` and the raw cache instances

This chapter documents all of those layers in one place, so you can see exactly:

* what is configurable
* when defaults are computed
* what is fixed by the module
* which settings are safe in production
* which settings need extra verification against the shared dependencies

For exact method signatures, see:

* **Chapter 4** for the core public surface
* **Chapter 5** for the advanced API contracts

This chapter is about **configuration behavior**, defaults, and strategy.

---

# **2. The Most Important Configuration Fact**

## **There is no public top-level store factory**

You cannot do this with the code provided:

```js
// This API does NOT exist in Store.js
const store = createStore({
  persist: true,
  uiKeys: ["errors"],
});
```

Instead, the exported singleton is created with fixed constructor-time defaults.

That changes how you should think about customization:

### **You can configure behavior, but not from one master options object**

Use this mental model:

| Configuration style                              | Exists? | Where it happens                                                                |
| ------------------------------------------------ | ------- | ------------------------------------------------------------------------------- |
| top-level `createStore(opts)`                    | **No**  | not exposed by this module                                                      |
| constructor-time configuration                   | **Yes** | hard-coded inside `GlobalStore`                                                 |
| runtime feature configuration                    | **Yes** | `param()`, `paramMiddleware()`, `enableRemotePersistence()`, `enableLiveSync()` |
| mutable policy surfaces                          | **Yes** | `store.uiKeys`, direct raw cache access, vault methods                          |
| full rebuild/re-instantiation through public API | **No**  | not supported by this file                                                      |

> **Note**
> This is a singleton-first module. That makes startup simple, but it also means some defaults are only changeable by editing source code or replacing internals in application code.

---

# **3. Configuration Surface Map**

This table is the fastest way to understand where configuration lives.

| Surface                     | How you configure it                             | When it applies                        | Can it change later?                            | Purpose                              |
| --------------------------- | ------------------------------------------------ | -------------------------------------- | ----------------------------------------------- | ------------------------------------ |
| app cache defaults          | hard-coded in `GlobalStore`                      | module import / singleton construction | not through supported API                       | durable app state                    |
| UI cache defaults           | hard-coded in `GlobalStore`                      | module import / singleton construction | not through supported API                       | transient UI/flash state             |
| model cache defaults        | hard-coded in `GlobalStore`                      | module import / singleton construction | not through supported API                       | cached param/model data              |
| vault construction defaults | hard-coded in `GlobalStore` and `EncryptedVault` | module import / vault construction     | partially, through runtime methods only         | encrypted-at-rest state              |
| routed UI key policy        | mutate `store.uiKeys`                            | runtime                                | **Yes**                                         | choose which keys route to `uiCache` |
| per-entry cache metadata    | pass `opts` to cache `.set()`                    | per write                              | **Yes**                                         | TTL and tags on entries              |
| param resolution policy     | `store.param(name, loader, opts)`                | registration time                      | **Yes**, by re-registering or mutating registry | routing/model transforms             |
| param middleware context    | `store.paramMiddleware(..., opts)`               | middleware creation time               | **Yes**, by creating a new middleware           | request-aware param resolution       |
| remote snapshot sync        | `store.enableRemotePersistence(opts)`            | runtime                                | **Yes**, by disabling and re-enabling           | HTTP GET/PUT snapshot sync           |
| live sync                   | `store.enableLiveSync(opts)`                     | runtime                                | **Yes**, by detaching and reattaching           | RawNode.Live patch sync              |
| default seeded values       | hard-coded in `_ensureDefaults()`                | singleton construction                 | only by later writes                            | baseline app state                   |

---

# **4. Hard-Coded Constructor Defaults**

Before you configure anything at runtime, `Store.js` already made several decisions for you.

## **4.1 Core cache defaults**

### **Persistent app cache**

| Setting      | Value         | Meaning                                 |
| ------------ | ------------- | --------------------------------------- |
| `maxSize`    | `500`         | LRU capacity for durable app entries    |
| `ttl`        | `0`           | no default expiry                       |
| `persist`    | `true`        | persisted by the underlying cache layer |
| `persistKey` | `"app_state"` | persistence namespace                   |
| `broadcast`  | `true`        | cross-tab broadcast enabled             |

### **UI-only cache**

| Setting     | Value   | Meaning                     |
| ----------- | ------- | --------------------------- |
| `maxSize`   | `500`   | LRU capacity for UI entries |
| `ttl`       | `0`     | no default expiry           |
| `persist`   | `false` | never persisted             |
| `broadcast` | `false` | never cross-tab broadcast   |

### **Model cache**

| Setting      | Value            | Meaning                        |
| ------------ | ---------------- | ------------------------------ |
| `maxSize`    | `500`            | LRU capacity for model entries |
| `ttl`        | `10 * 60 * 1000` | 10-minute default expiry       |
| `persist`    | `true`           | persisted                      |
| `persistKey` | `"app_models"`   | persistence namespace          |
| `broadcast`  | `true`           | cross-tab broadcast enabled    |

---

## **4.2 Default routed UI keys**

The store begins with these keys routed into the non-persistent UI cache:

```js
new Set([
  "notifications",
  "errors",
  "old",
])
```

These are the only built-in UI-only keys.

Everything else routes into the durable app cache unless you change `store.uiKeys`.

---

## **4.3 Default seeded state**

These values are only written **if currently missing**:

| Key             | Default   | Destination |
| --------------- | --------- | ----------- |
| `user`          | `null`    | app cache   |
| `theme`         | `"light"` | app cache   |
| `notifications` | `[]`      | UI cache    |
| `errors`        | `{}`      | UI cache    |
| `old`           | `{}`      | UI cache    |

> **Important**
> These are **seed defaults**, not forced overrides. If persisted or previously written state exists, `_ensureDefaults()` does not replace it.

---

## **4.4 Built-in helper policy defaults**

Some behaviors are fixed by the source code and are not exposed as configurable settings.

| Behavior                              | Fixed value                       |
| ------------------------------------- | --------------------------------- |
| notification auto-remove delay        | `3000 ms`                         |
| logout notification text              | `"You have been logged out."`     |
| login welcome format                  | `Welcome back, ${userData.name}!` |
| theme toggle values                   | `"light"` and `"dark"` only       |
| flash keys reset by `clearFlash()`    | `errors` and `old` only           |
| main `store.cache.serialize()` target | app cache only                    |
| main `store.cache.hydrate()` target   | app cache only                    |
| remote sync target                    | app cache only                    |
| live sync target                      | app cache only                    |
| vault persisted record key            | `"snapshot"`                      |

These are **module policies**, not runtime knobs.

---

## **4.5 Example — Inspecting baseline configuration**

```js
import { store } from "/resources/assets/js/reactive/core/Store.js";

console.log([...store.uiKeys]);
// ["notifications", "errors", "old"]

console.log(store.cache.get("user"));   // null on a clean start
console.log(store.cache.get("theme"));  // "light" on a clean start
console.log(store.cache.get("errors")); // {}
```

---

# **5. Routing Policy Configuration: `store.uiKeys`**

The simplest and most important mutable configuration surface is:

```js
store.uiKeys
```

This `Set` determines whether a key routes into the transient UI cache instead of the persistent app cache.

---

## **5.1 What changing `uiKeys` actually does**

When you write through `store.cache`, routing is decided by:

```js
typeof key !== "symbol" && store.uiKeys.has(String(key))
```

That means:

* keys in `uiKeys` are treated as UI-only
* those keys stop participating in normal app persistence and app broadcast
* the routed cache still presents one unified API

---

## **5.2 Recommended uses**

Add a key to `store.uiKeys` when it represents:

* temporary banners
* validation-like state
* wizard progress that should not survive reloads
* one-shot UI feedback
* modal-only or screen-only state

Do **not** add a key when the value should remain durable across reloads or tabs.

---

## **5.3 Example — Add a new UI-only key**

```js
store.uiKeys.add("flashBanner");

store.cache.set("flashBanner", {
  text: "Profile saved",
  kind: "success",
});

console.log(store.uiCache.get("flashBanner"));
// { text: "Profile saved", kind: "success" }

console.log(store.appCache.get("flashBanner"));
// undefined
```

---

## **5.4 Example — Move a key back to durable routing**

```js
store.uiKeys.delete("flashBanner");

store.cache.set("flashBanner", {
  text: "Persist me now",
});

console.log(store.appCache.get("flashBanner"));
// { text: "Persist me now" }
```

---

## **5.5 Gotchas**

### **Routing changes affect future writes, not past data**

If you add a key to `uiKeys`, existing values already stored in `appCache` do not automatically move.

If you delete a key from `uiKeys`, existing UI-cache values do not automatically migrate into `appCache`.

### **Selectors do not rebind automatically**

If you create a selector before changing routing:

```js
const banner = store.cache.select("flashBanner");
```

and later add `"flashBanner"` to `uiKeys`, that selector remains bound to the cache it originally selected.

> **Best practice**
> Set up your `uiKeys` policy early in app boot, before you create long-lived selectors or subscriptions for those keys.

---

## **5.6 Recommended preset — “Strict flash state”**

If your app uses lots of transient UI keys, define them up front:

```js
[
  "notifications",
  "errors",
  "old",
  "flashBanner",
  "dialogState",
  "toastQueue",
].forEach((key) => store.uiKeys.add(key));
```

This keeps your persistence boundary explicit and predictable.

---

# **6. Per-Write Cache Configuration**

Even though the top-level caches are constructed with fixed defaults, individual entries can still be configured when written.

This happens through the `opts` object passed to cache `.set()`.

---

## **6.1 Routed cache write options**

`store.cache.set(key, value, opts)` forwards `opts` to the selected underlying cache.

With the bundled `createCache()` dependency, the visible supported per-write fields are:

| Option | Type     |                Default | Meaning                             | Where it applies                             |
| ------ | -------- | ---------------------: | ----------------------------------- | -------------------------------------------- |
| `ttl`  | number   | selected cache default | entry-specific TTL in milliseconds  | app cache, UI cache, models, vault raw cache |
| `tags` | string[] |                   none | metadata tags stored with the entry | app cache, UI cache, models, vault raw cache |

> **Note**
> `store.cache.set()` itself returns the stored value, not the cache object. The raw `createCache().set()` returns the cache API object. That difference matters when you write wrappers or chain logic.

---

## **6.2 Example — Short-lived app state**

```js
store.cache.set("sessionHint", "expires soon", {
  ttl: 5000,
});

console.log(store.cache.get("sessionHint"));
// "expires soon"
```

This uses a per-entry TTL even though the app cache default TTL is `0`.

---

## **6.3 Example — Tagged model cache entry**

```js
store.models.set("doc:getting-started", {
  slug: "getting-started",
  title: "Getting Started",
}, {
  ttl: 60_000,
  tags: ["docs", "public"],
});
```

---

## **6.4 What you cannot configure through `Store.js` write options**

The dependency cache supports many policy-level features internally, but `Store.js` does **not** expose public reconfiguration for things like:

* `maxBytes`
* `swr`
* `staleOnFocus`
* `staleOnReconnect`
* `dedupeInterval`
* offline queue settings
* cache plugins
* scheduling mode
* persistence throttle
* persistence driver selection

Those are part of the underlying cache implementation, but not surfaced as top-level `Store.js` configuration.

> **Best practice**
> Treat `store.appCache`, `store.uiCache`, and `store.models` as **preconfigured cache domains**, not as fully user-constructed cache factories.

---

## **6.5 Recommended preset — “Ephemeral-but-tagged UI state”**

If you want transient state that still benefits from metadata:

```js
store.uiKeys.add("toastQueue");

store.cache.set("toastQueue", [
  { id: 1, text: "Saved." },
], {
  tags: ["ui", "toast"],
});
```

This stays UI-only while still attaching metadata to the underlying cache entry.

---

# **7. Param Configuration Deep Dive**

The param registry is one of the richest configuration surfaces in the module.

It is where you decide:

* what names represent param types
* how raw params are validated
* how models are loaded
* how models serialize back into URLs
* which cache stores them
* how route field aliases map to canonical model names

---

## **7.1 Full param options table**

| Option        | Type                                         |                               Default | Meaning                                 | Notes                                                           |
| ------------- | -------------------------------------------- | ------------------------------------: | --------------------------------------- | --------------------------------------------------------------- |
| `cache`       | `"models"` | `"cache"` | custom cache object |                            `"models"` | target cache for hit checks and storage | falsy values also resolve to `"models"`                         |
| `ttlMs`       | number                                       |                           `undefined` | intended per-entry TTL override         | forwarded as `ttlMs`, not `ttl`                                 |
| `where`       | `RegExp` | function                          |                           `undefined` | validates raw or transformed key        | function receives `(key, ctx)`                                  |
| `key`         | function                                     |                                `null` | reverse serializer for model objects    | used by `serializeParam()` and object input in `resolveParam()` |
| `cacheKey`    | function                                     | ``(raw) => `${name}:${String(raw)}``` | builds actual cache key                 | called after reverse transform                                  |
| `aliases`     | string or string[]                           |                                  none | alias source with highest precedence    | first alias field wins                                          |
| `alias`       | string or string[]                           |                                  none | alias synonym                           | used only if `aliases` is nullish                               |
| `routeParams` | string or string[]                           |                                  none | alias synonym                           | lower precedence                                                |
| `routeParam`  | string or string[]                           |                                  none | alias synonym                           | lower precedence                                                |
| `param`       | string or string[]                           |                                  none | alias synonym                           | lower precedence                                                |
| `params`      | string or string[]                           |                                  none | alias synonym                           | lower precedence                                                |
| `field`       | string or string[]                           |                                  none | alias synonym                           | lowest precedence                                               |

---

## **7.2 Default computation rules**

### **Cache selection**

The cache is normalized like this:

```js
opts.cache === "cache"
  ? store.cache
  : (opts.cache === "models" || !opts.cache)
    ? store.models
    : opts.cache
```

That means:

* `"cache"` explicitly selects the routed main cache
* `"models"` explicitly selects the model cache
* `undefined`, `null`, `false`, `0`, or `""` also fall back to `store.models`
* a custom cache-like object is accepted as-is

> **Important**
> There is **no built-in “disable caching” flag**. If you want a no-op cache, pass a custom object instead of `false`.

---

### **Alias precedence**

Only the **first defined alias source** is used:

```js
opts.aliases ?? opts.alias ?? opts.routeParams ?? opts.routeParam ?? opts.param ?? opts.params ?? opts.field
```

These are not merged together.

---

### **Default cache key**

If you do not supply `cacheKey`, the default is:

```js
(raw) => `${name}:${String(raw)}`
```

That is easy to reason about and is good enough for most param types.

---

## **7.3 Recommended presets**

### **Preset A — Slug-based document model**

Use this when the route field is a slug and the object serializes cleanly through `.slug`.

```js
store.param("doc", async (slug) => {
  return fetch(`/api/docs/${slug}`).then((r) => r.json());
}, {
  alias: ["slug"],
  where: /^[a-z0-9-]+$/i,
  key: (doc) => doc.slug,
  cache: "models",
  cacheKey: (slug) => `doc:${slug}`,
});
```

### **Preset B — Numeric ID model**

Use this when route params are numeric and you want explicit validation.

```js
store.param("user", async (id) => {
  return fetch(`/api/users/${id}`).then((r) => r.json());
}, {
  alias: ["userId"],
  where: /^\d+$/,
  key: (user) => user.id,
  cache: "models",
  cacheKey: (id) => `user:${id}`,
});
```

### **Preset C — Route object serialization only**

Use this when reverse URL generation matters, but you do not want to rely on a built-in cache domain.

```js
const passthroughCache = {
  has() { return false; },
  get() { return undefined; },
  set() {},
};

store.param("preview", async (id) => ({ id }), {
  alias: ["previewId"],
  key: (record) => record.id,
  cache: passthroughCache,
});
```

---

## **7.4 `ttlMs` caveat**

`Store.js` stores and forwards `ttlMs`, but the bundled `createCache().set()` visibly consumes `ttl`, not `ttlMs`.

That means the intended API shape is clear, but the dependency bridge is not perfectly aligned.

### **Practical reading**

* `ttlMs` is part of the `Store.js` param configuration contract
* built-in cache backends need verification if you expect per-param TTL override to work exactly as named
* the model cache’s default 10-minute TTL still applies when using `store.models`

> **Best practice**
> If precise TTL override matters, verify it in your runtime or use a custom cache object that explicitly accepts `{ ttlMs }`.

---

## **7.5 Example — Strong param configuration**

```js
store.param("doc", async (slug, ctx) => {
  const res = await fetch(`/api/docs/${slug}?lang=${ctx.lang}`);
  return res.json();
}, {
  alias: ["slug"],
  where: /^[a-z0-9-]+$/i,
  key: (doc) => doc.slug,
  cache: "models",
  cacheKey: (slug) => `doc:${slug}`,
  ttlMs: 60_000,
});
```

---

## **7.6 Example — Alias-first route design**

```js
store.param("product", async (sku) => {
  return { sku, title: `Product ${sku}` };
}, {
  aliases: ["sku"],
  key: (product) => product.sku,
});
```

This lets route code think in terms of `sku`, while the store still uses `product` as the canonical resolver name.

---

# **8. Param Middleware Configuration Deep Dive**

`paramMiddleware()` is a smaller configuration surface, but an important one.

## **8.1 Middleware options table**

| Surface      | Type   |     Default | Meaning                                                                 |
| ------------ | ------ | ----------: | ----------------------------------------------------------------------- |
| `paramName`  | string |           — | canonical registered param name                                         |
| `paramField` | string | `paramName` | field name to read from `req.params`                                    |
| `opts`       | object |        `{}` | extra context merged into `{ req, res }` and passed to `resolveParam()` |

This configuration does not change the resolver itself. It only changes how request context is supplied and which field is read from `req.params`.

---

## **8.2 Recommended preset — Request-aware document binding**

```js
const bindDoc = store.paramMiddleware("doc", "slug", {
  lang: "en",
  preview: false,
});
```

Your loader then sees:

```js
{ req, res, lang: "en", preview: false }
```

as the `ctx` object.

---

## **8.3 Best practice**

Use `paramMiddleware()` when you want:

* a centralized route-model binding flow
* one place to inject request-aware flags
* consistent `req.models.<name>` population

Do **not** use it if your server adapter cannot supply a meaningful Express-style `next()` function.

---

# **9. Vault Configuration Deep Dive**

The vault is configurable in two distinct layers:

1. **construction defaults**, which are mostly fixed by the exported singleton
2. **runtime usage choices**, such as how you unlock, lock, and save it

---

## **9.1 Vault construction defaults**

Inside the exported store, the vault is created like this:

```js
new EncryptedVault({
  key: "app_vault",
  throttleMs: 350,
  maxSize: 200,
});
```

The vault constructor then derives more defaults.

### **Effective vault defaults**

| Setting                         | Effective value         | How it is computed                 |
| ------------------------------- | ----------------------- | ---------------------------------- |
| `key`                           | `"app_vault"`           | explicitly passed by `GlobalStore` |
| `throttleMs`                    | `350`                   | explicitly passed by `GlobalStore` |
| `channel`                       | `"app_vault:bc"`        | defaulted from `key`               |
| `kdf.salt`                      | `"rawnode-store-vault"` | constructor default                |
| `kdf.iterations`                | `150000`                | constructor default                |
| in-memory cache `maxSize`       | `200`                   | explicitly passed by `GlobalStore` |
| in-memory cache `ttl`           | `0`                     | fixed in `EncryptedVault`          |
| in-memory cache `persist`       | `false`                 | fixed in `EncryptedVault`          |
| in-memory cache `broadcast`     | `false`                 | fixed in `EncryptedVault`          |
| persistence payload compression | `true`                  | fixed in `EncryptedVault`          |
| persistence payload encryption  | `true`                  | fixed in `EncryptedVault`          |

---

## **9.2 What is configurable at runtime**

| Surface                  | How you configure it                      | Effect                             |
| ------------------------ | ----------------------------------------- | ---------------------------------- |
| unlock material          | `store.vault.unlock(secret)`              | passphrase or `CryptoKey`          |
| memory retention on lock | `store.vault.lock({ clearMemory })`       | keep or clear plaintext in memory  |
| save timing              | `store.vault.saveNow()` or passive writes | immediate or throttled persistence |
| stored keys/values       | `store.vault.set(k, v, opts)`             | normal vault entry data            |

---

## **9.3 What is *not* publicly configurable in normal use**

There is no public `createVault(opts)` API on this module, so you cannot cleanly reconfigure these without changing source or replacing internals yourself:

* vault persistence record key (`"snapshot"`)
* vault payload format
* default compression/encryption flags
* default KDF salt and iterations
* vault cache size and throttle window
* broadcast channel naming scheme
* persistence driver store names and database names

> **Important**
> `store.vault.key` is a readable property, but changing it after construction does **not** rebuild the already-created persistence driver or the already-created throttled save function.

---

## **9.4 Recommended presets**

### **Preset A — Standard interactive vault session**

Use this for ordinary sensitive-value flows:

```js
await store.vault.unlock("correct horse battery staple");

store.vault.set("token", "abc123");
await store.vault.saveNow();

store.vault.lock({ clearMemory: true });
```

### **Preset B — Controlled in-memory retention**

Use only when you need to temporarily remove the crypto key but keep decrypted values in memory:

```js
await store.vault.unlock("correct horse battery staple");
store.vault.set("draftSecret", "temporary");

store.vault.lock({ clearMemory: false });
```

### **Preset C — Hard reset**

Use when the vault should be fully forgotten:

```js
await store.vault.wipe();
```

---

## **9.5 Best practice**

Keep the vault for values that are:

* sensitive enough to avoid ordinary app persistence
* small enough to fit a whole-snapshot persistence model
* not needed in cross-tab or remote snapshot sync by default

Do **not** treat it as an XSS defense.

---

# **10. Remote Snapshot Configuration Deep Dive**

Remote persistence is the main runtime configuration surface for synchronizing durable app state with a server.

You enable it by calling:

```js
store.enableRemotePersistence(opts)
```

---

## **10.1 Full option table**

| Option           | Type                    |                 Default | Meaning                                 | Notes                                                  |
| ---------------- | ----------------------- | ----------------------: | --------------------------------------- | ------------------------------------------------------ |
| `pullUrl`        | string                  | `"/api/store/snapshot"` | URL for GET pull                        | string-coerced                                         |
| `pushUrl`        | string                  |       same as `pullUrl` | URL for PUT push                        | string-coerced                                         |
| `pullOnStart`    | boolean                 |                  `true` | pull immediately after enable           | non-blocking                                           |
| `pushOnChange`   | boolean                 |                  `true` | subscribe to cache changes and push     | throttled                                              |
| `pushThrottleMs` | number                  |                  `1200` | throttle window for push-on-change      | integer-clamped                                        |
| `pushIntervalMs` | number                  |                     `0` | periodic push interval                  | `0` disables                                           |
| `allow`          | array                   |                  `null` | allow-list for outbound and pulled keys | compared as raw key values                             |
| `deny`           | array                   |     `["errors", "old"]` | deny-list for outbound and pulled keys  | mostly defensive because target is app cache           |
| `strategy`       | `"merge"` | `"replace"` |               `"merge"` | controls pull behavior                  | `"replace"` hydrates; it does not clear unrelated keys |
| `headers`        | object or function      |                    `{}` | extra request headers                   | function called per request                            |
| `credentials`    | string                  |         `"same-origin"` | fetch credentials mode                  | passed directly to `fetch`                             |

---

## **10.2 Option interactions**

### **`pullUrl` and `pushUrl`**

If you omit `pushUrl`, it inherits `pullUrl`.

That makes this configuration valid:

```js
store.enableRemotePersistence({
  pullUrl: "/api/me/store",
});
```

and both GET and PUT will target `/api/me/store`.

---

### **`pullOnStart`**

This does **not** block initial rendering.

The store enables remote persistence and then kicks off pull asynchronously.

Use `pullOnStart: false` when:

* startup should never hit the network automatically
* the user must authenticate first
* you want full manual control over the first pull

---

### **`pushOnChange` + `pushThrottleMs`**

These work together.

If `pushOnChange` is enabled, the store subscribes to all changes on `appCache` and uses a throttled push function.

Use a higher `pushThrottleMs` when:

* state changes are bursty
* your app writes many small updates rapidly
* the server endpoint is expensive

Use a lower value when:

* you want faster remote convergence
* state changes are infrequent

---

### **`pushIntervalMs`**

This is independent of `pushOnChange`.

You can use it for periodic checkpointing:

* with `pushOnChange: false`
* or in combination with change-triggered push

---

### **`allow` / `deny`**

Filtering happens on the snapshot entries themselves.

These are good for keeping remote state focused, for example:

```js
store.enableRemotePersistence({
  allow: ["user", "theme", "preferences"],
});
```

> **Best practice**
> Use an explicit `allow` list in production whenever only a small subset of app state belongs on the server.

---

### **`strategy`**

#### **`"merge"`**

Only fills **missing** local keys.

#### **`"replace"`**

Calls `cache.hydrate(filtered)`.

That means `"replace"` is **not** a destructive mirror of the remote snapshot. It does not clear unrelated local keys first.

---

### **`headers` and `credentials`**

Use these for:

* CSRF protection
* auth headers
* tenancy headers
* app versioning
* cookie-based same-origin requests

---

## **10.3 Recommended presets**

### **Preset A — Conservative bootstrap**

Good when the server is the bootstrap source, but local state should remain in control after that.

```js
store.enableRemotePersistence({
  pullOnStart: true,
  pushOnChange: false,
  strategy: "merge",
});
```

### **Preset B — Typical authenticated app state**

Good for durable user/session/theme-like state.

```js
store.enableRemotePersistence({
  pullUrl: "/api/me/store",
  pushUrl: "/api/me/store",
  pullOnStart: true,
  pushOnChange: true,
  pushThrottleMs: 1200,
  allow: ["user", "theme"],
  credentials: "same-origin",
  headers() {
    return {
      "X-CSRF-TOKEN": window.csrfToken,
    };
  },
});
```

### **Preset C — Periodic checkpointing**

Good when you want fewer write bursts.

```js
store.enableRemotePersistence({
  pullOnStart: true,
  pushOnChange: false,
  pushIntervalMs: 30_000,
  strategy: "merge",
});
```

### **Preset D — Narrow remote state**

Good when only one or two keys should ever travel remotely.

```js
store.enableRemotePersistence({
  allow: ["theme"],
  pullOnStart: true,
  pushOnChange: true,
});
```

---

## **10.4 What is intentionally fixed**

Remote sync always targets:

```js
store.appCache
```

not:

* `store.cache` as a full routed facade
* `store.uiCache`
* `store.models`
* `store.vault`

That is an important design policy, not an omission.

---

## **10.5 Best practice**

Keep remote persistence focused on:

* identity/session-like state
* preferences
* durable app-level state that the server should understand

Do **not** include:

* transient validation errors
* old form input
* notification queues
* vault data
* large, volatile model caches unless you truly want snapshot-style replication

---

# **11. Live Sync Configuration Deep Dive**

Live sync is configured by calling:

```js
store.enableLiveSync(opts)
```

Unlike remote snapshot sync, this returns a detach handle instead of storing the whole session internally.

---

## **11.1 Wrapper-level option view**

These are the values `Store.js` itself reads or computes:

| Option     |             Default | Meaning                                             |
| ---------- | ------------------: | --------------------------------------------------- |
| `room`     |             `"app"` | room name passed to the live-sync dependency        |
| `allow`    | `["user", "theme"]` | intended default allow-list computed by the wrapper |
| other keys |           forwarded | passed through to `attachLiveSyncedCache()`         |

---

## **11.2 Dependency-level option view**

The supplied live-sync dependency actually reads:

| Option      |           Default | Meaning                      |
| ----------- | ----------------: | ---------------------------- |
| `room`      | `"state:default"` | room name                    |
| `event`     |  `"cache:update"` | event name used for messages |
| `allowKeys` |            `null` | allow-list for synced keys   |
| `denyKeys`  |            `null` | deny-list for synced keys    |

---

## **11.3 The important mismatch**

`Store.js` computes an `allow` array.

The shared `attachLiveSyncedCache()` implementation reads `allowKeys`, not `allow`.

That means the wrapper’s intended “safe default” filter is conceptually clear, but not perfectly aligned with the visible dependency contract.

> **⚠️ Needs verification**
> In real usage, prefer `allowKeys` and `denyKeys` explicitly until you confirm your exact runtime version.

---

## **11.4 Recommended presets**

### **Preset A — Explicit allow-list**

This is the safest production starting point.

```js
const live = store.enableLiveSync({
  room: "app",
  allowKeys: ["user", "theme"],
});
```

### **Preset B — Room-specific sync channel**

Good when multiple apps or scopes share the same live infrastructure.

```js
const live = store.enableLiveSync({
  room: "dashboard:preferences",
  event: "dashboard:cache",
  allowKeys: ["theme"],
});
```

### **Preset C — Defensive deny-list**

Use when many keys can change locally, but a small subset must never sync.

```js
const live = store.enableLiveSync({
  room: "app",
  denyKeys: ["authToken", "secretDraft"],
});
```

---

## **11.5 Detach discipline**

Because live sync is not stored internally the way remote snapshot sync is, you should manage the handle yourself:

```js
let live = null;

function enablePreferencesSync() {
  live?.detach();
  live = store.enableLiveSync({
    room: "prefs",
    allowKeys: ["theme"],
  });
}
```

> **Best practice**
> Always keep the detach handle if there is any chance you will re-enable live sync later.

---

## **11.6 What is intentionally fixed**

Live sync always operates on:

```js
store.appCache
```

That means UI-only keys and vault data are not part of the default live-sync target.

---

## **11.7 Best practice**

Live sync works best for:

* preferences like theme
* durable presence-ish state
* low-latency app settings
* a small set of clearly named keys

It is a poor fit for:

* large snapshots
* sensitive secrets
* complex object graphs that need authoritative reconciliation
* state domains that must survive reconnects perfectly without a separate bootstrap source

For stronger recovery semantics, combine live sync with remote snapshot sync.

---

# **12. What `Store.js` Does *Not* Expose as Public Configuration**

This section is as important as the option tables.

Because the store is prebuilt, many dependency-level features are **not** surfaced as supported `Store.js` configuration.

## **12.1 Not exposed as first-class store options**

| Capability exists in dependency?                  | Exposed as supported `Store.js` config? | Notes                                          |
| ------------------------------------------------- | --------------------------------------- | ---------------------------------------------- |
| cache plugin bus                                  | No                                      | app/UI/model caches are already constructed    |
| SWR timing                                        | No                                      | not configurable through `Store.js` public API |
| stale-on-focus                                    | No                                      | not surfaced                                   |
| stale-on-reconnect                                | No                                      | not surfaced                                   |
| offline queue policy                              | No                                      | not surfaced                                   |
| scheduler mode                                    | No                                      | not surfaced                                   |
| cache `maxBytes`                                  | No                                      | not surfaced                                   |
| persistence throttle for app/models cache         | No                                      | not surfaced                                   |
| persistence driver selection for app/models cache | No                                      | not surfaced                                   |
| vault persistence DB/store schema                 | No                                      | not surfaced                                   |
| helper notification timeout                       | No                                      | fixed at 3 seconds                             |
| helper message strings                            | No                                      | fixed in source                                |
| theme variants                                    | No                                      | only light/dark toggle logic is built in       |

---

## **12.2 Practical implication**

If you need:

* a different default app cache size
* a different models TTL baseline
* different vault KDF defaults
* different cache scheduling policy
* different persistence namespaces
* a store factory instead of a singleton

then you are moving beyond “runtime configuration” and into one of these approaches:

1. **edit `Store.js` source**
2. **wrap the exported store with your own policy layer**
3. **replace exposed internals knowingly in app code**
4. **build a sibling module instead of using the singleton as-is**

That is not a limitation of JavaScript. It is the intended shape of this module.

---

# **13. Configuration Presets by Use Case**

This section turns the option tables into practical choices.

## **13.1 “Traditional app shell” preset**

Use when you want durable app state, ephemeral flash state, and minimal sync complexity.

```js
store.uiKeys.add("flashBanner");

store.param("doc", async (slug) => {
  return fetch(`/api/docs/${slug}`).then((r) => r.json());
}, {
  alias: ["slug"],
  where: /^[a-z0-9-]+$/i,
  key: (doc) => doc.slug,
  cache: "models",
});
```

### **Why this works**

* simple
* durable app state stays local
* route data gets cache support
* no background sync complexity

---

## **13.2 “Authenticated durable state” preset**

Use when user identity and preferences should sync to a server.

```js
store.enableRemotePersistence({
  pullUrl: "/api/me/store",
  pushUrl: "/api/me/store",
  pullOnStart: true,
  pushOnChange: true,
  pushThrottleMs: 1200,
  allow: ["user", "theme"],
  credentials: "same-origin",
});
```

### **Why this works**

* app boot can hydrate from the server
* writes are throttled
* UI-only flash state stays local
* remote scope stays narrow

---

## **13.3 “Realtime preference sync” preset**

Use when theme or similar preferences should converge quickly across sessions.

```js
const live = store.enableLiveSync({
  room: "prefs",
  allowKeys: ["theme"],
});
```

### **Why this works**

* tiny patch surface
* low sensitivity
* easy to reason about
* easy to detach later

---

## **13.4 “Sensitive local secrets” preset**

Use when a small set of values should be encrypted at rest.

```js
await store.vault.unlock("correct horse battery staple");
store.vault.set("apiToken", "abc123");
await store.vault.saveNow();
```

### **Why this works**

* values do not go through normal app persistence
* whole vault snapshot is encrypted
* lock/wipe flows are explicit

---

## **13.5 “Strictly ephemeral UI” preset**

Use when you want a strong guarantee that display-only state does not persist.

```js
[
  "notifications",
  "errors",
  "old",
  "wizardStep",
  "toastQueue",
  "modalState",
].forEach((key) => store.uiKeys.add(key));
```

### **Why this works**

* clear persistence boundary
* remote sync and app persistence remain focused
* easy mental model for future maintainers

---

# **14. Performance Notes**

Configuration choices directly affect runtime cost.

## **14.1 Cheap choices**

These are low-cost and safe to change often:

* `store.uiKeys`
* param aliasing
* `where` constraints
* `cacheKey` formatting
* remote allow/deny lists
* live allow/deny lists

## **14.2 More expensive choices**

These change actual workload:

* aggressive remote `pushIntervalMs`
* very low `pushThrottleMs`
* broad live-sync key sets
* expensive param loaders
* large vault snapshots with frequent writes
* short TTLs that cause repeated cache churn

## **14.3 Good defaults for most apps**

| Need                 | Good default                                                   |
| -------------------- | -------------------------------------------------------------- |
| remote push rate     | `1200 ms` throttle                                             |
| model cache baseline | built-in 10-minute TTL                                         |
| live sync filtering  | explicit `allowKeys`                                           |
| vault save behavior  | keep built-in throttle and call `saveNow()` only at key points |
| UI key policy        | define early and keep it explicit                              |

---

# **15. Security & Safety Notes**

Configuration is also a security boundary.

## **15.1 Do not put secrets in the wrong cache**

If a value is sensitive:

* **do not** store it in `store.cache` unless durable app persistence is truly acceptable
* prefer `store.vault` when encrypted-at-rest behavior is required

## **15.2 Keep remote state narrow**

Use `allow` lists for remote persistence whenever possible.

The smaller the remote snapshot surface, the easier it is to reason about:

* server contracts
* security review
* state ownership
* debugging

## **15.3 Keep live sync even narrower**

For live sync, explicit `allowKeys` is the safest posture.

Do not sync:

* secrets
* large caches
* flash/UI noise
* state that cannot tolerate best-effort patch delivery

## **15.4 Vault configuration is not XSS protection**

Even a perfectly chosen passphrase does not protect unlocked vault contents from hostile scripts already running in the page.

---

# **16. Summary**

`Store.js` is configurable, but in a very specific way.

## **What is fixed**

The singleton ships with:

* prebuilt app/UI/model caches
* a prebuilt vault
* default routed UI keys
* seeded default state
* fixed helper policies

## **What you configure at runtime**

You shape behavior through:

* `store.uiKeys`
* cache per-write metadata
* `store.param(..., opts)`
* `store.paramMiddleware(..., opts)`
* `store.enableRemotePersistence(opts)`
* `store.enableLiveSync(opts)`
* vault unlock/lock/save flows

## **What you should remember most**

The module is built around **state domains**, not just one state bag:

* durable app state
* ephemeral UI state
* cached model state
* encrypted vault state
* optional remote snapshot state
* optional live patch state

The best configuration strategy is to keep each domain narrow and intentional.

The next chapter will move from configuration theory into concrete application patterns and start the first large recipes section.

---

Reply: **“Begin Chapter 7”** to continue.

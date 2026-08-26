# **RawNode Reactive — Store.js Documentation**

## **CHAPTER 5 — API Reference: Params, Vault, Remote Sync, Live Sync**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter documents the **advanced public surface** of `Store.js`.

These APIs are what turn the module from a simple application store into a more ambitious coordination layer:

* **param registration and resolution** for route-model-style workflows
* an **encrypted-at-rest vault** for sensitive persisted values
* **remote snapshot persistence** over HTTP
* **RawNode.Live realtime synchronization** for cache patches across devices or sessions

These features are optional. You can build plenty of applications using only the core APIs from Chapter 4. But when you need model resolution, controlled persistence, or synchronization beyond the current tab, this is the part of the module that matters most.

---

# **2. What These Advanced APIs Solve**

The core store already gives you durable state and UI-only state. The advanced surface solves the next layer of application problems.

### **✔ Param APIs solve route-model glue**

Instead of manually:

* validating a raw route parameter
* fetching a model
* caching the result
* converting model objects back into route-safe values

you can register one resolver and let the store coordinate those steps.

---

### **✔ Vault APIs solve encrypted-at-rest persistence**

Some client-side values are too sensitive for ordinary persisted app state. The vault gives you a separate cache that can be:

* unlocked with a passphrase or `CryptoKey`
* persisted as an encrypted snapshot
* locked again later
* wiped entirely when needed

---

### **✔ Remote snapshot APIs solve server-backed state continuity**

If you want the client’s durable app state to survive beyond one browser instance, the store can:

* **pull** a snapshot from a server
* **push** a snapshot to a server
* do this on startup, on change, or on an interval

---

### **✔ Live sync solves cross-device or multi-session patch propagation**

When `RawNode.Live` is available, the store can publish cache changes into a room and apply remote changes back into the app cache.

---

# **3. Advanced API Surface Overview**

## **3.1 Public surface in this chapter**

| Member                                | Type   | Purpose                                           | Stable?     |
| ------------------------------------- | ------ | ------------------------------------------------- | ----------- |
| `store.param()`                       | method | register a param resolver                         | ✅ Confirmed |
| `store.getParam()`                    | method | read a registered param entry                     | ✅ Confirmed |
| `store.serializeParam()`              | method | reverse-transform objects for route generation    | ✅ Confirmed |
| `store.resolveParam()`                | method | resolve raw params into loaded models             | ✅ Confirmed |
| `store.paramMiddleware()`             | method | adapt param resolution to Express-like middleware | ✅ Confirmed |
| `store.vault`                         | object | encrypted-at-rest storage domain                  | ✅ Confirmed |
| `store.enableRemotePersistence()`     | method | start remote snapshot sync                        | ✅ Confirmed |
| `store.disableRemotePersistence()`    | method | stop remote snapshot sync                         | ✅ Confirmed |
| `store.pullRemoteSnapshot()`          | method | manually pull a remote snapshot                   | ✅ Confirmed |
| `store.pushRemoteSnapshot()`          | method | manually push a remote snapshot                   | ✅ Confirmed |
| `store.enableLiveSync()`              | method | attach RawNode.Live patch sync                    | ✅ Confirmed |
| returned live-sync handle `.detach()` | method | stop the attached live sync session               | ✅ Confirmed |

---

## **3.2 Important compatibility warnings before you use them**

The advanced APIs rely heavily on the exact contract exposed by the shared cache and persistence dependencies.

### **⚠️ Needs verification — cache `.has()` contract**

`Store.js` calls `.has()` in several advanced paths:

* startup cleanup on `appCache`
* `store.cache.has()`
* `store.vault.has()`
* `store.resolveParam()` cache hit checks
* remote snapshot merge mode

However, the shared `create-cache.js` snapshot provided alongside this module does **not visibly export** `.has()` on the returned cache facade.

That means the advanced APIs are written against a cache contract that includes:

* `get`
* `set`
* `has`
* `select`

but the bundled dependency snapshot only clearly confirms:

* `get`
* `set`
* `select`
* `del`
* `subscribe`
* `serialize`
* `hydrate`

> **Warning**
> If these exact files are used together with no extra compatibility layer, `.has()`-dependent paths need verification in your runtime.

### **⚠️ Needs verification — vault persistence namespace**

The vault stores its encrypted snapshot under the hard-coded record key:

```js
"snapshot"
```

The `vault.key` property is **not** used as that record key. It is also not forwarded as a recognized `idbPersistence()` namespace option.

This matters for wipe semantics and for collision expectations, and it is documented in detail below.

---

# **4. Param APIs**

## **4.1 Mental model**

The param system turns the store into a lightweight route-model registry.

You register a resolver once:

```js
store.param("doc", async (slug) => fetchDoc(slug), {
  alias: ["slug"],
  key: (doc) => doc.slug,
});
```

From there, the store can do both directions:

```text
raw route param  ---> resolveParam() ---> loaded model
model object     ---> serializeParam() ---> route-safe primitive
```

It can also cache the loaded result and inject it into an Express-style middleware flow.

---

## **4.2 Param registry data model**

Each registered param entry contains these normalized fields:

| Field      | Type                              | Meaning                                      |
| ---------- | --------------------------------- | -------------------------------------------- |
| `load`     | function                          | loader used by `resolveParam()`              |
| `where`    | `RegExp \| function \| undefined` | constraint checker                           |
| `key`      | `function \| null`                | reverse serializer for model objects         |
| `cacheKey` | function                          | key builder used before cache lookup/storage |
| `ttlMs`    | `number \| undefined`             | optional TTL override value                  |
| `cache`    | cache-like object                 | cache used for hit checks and storage        |

Aliases are stored separately in an internal map from route param name to canonical param name.

---

## **4.3 `store.param(name, loader, opts = {})`**

### **Signature**

```js
store.param(name, loader, opts = {})
```

### **Purpose**

Registers a param resolver under a canonical name and optionally maps aliases for route parameter names.

### **Parameters**

| Parameter | Type                            | Required | Meaning                                       |
| --------- | ------------------------------- | -------- | --------------------------------------------- |
| `name`    | string-like                     | Yes      | canonical resolver name                       |
| `loader`  | function or object with `.load` | Yes      | async or sync resolver used to load the model |
| `opts`    | object                          | No       | registration options                          |

### **Options**

| Option        | Type                                         |                              Default | Meaning                                           | Notes                                                                          |
| ------------- | -------------------------------------------- | -----------------------------------: | ------------------------------------------------- | ------------------------------------------------------------------------------ |
| `cache`       | `"models"` | `"cache"` | custom cache object |                           `"models"` | selects the cache used for hit checks and storage | falsy values also resolve to `"models"`                                        |
| `ttlMs`       | number                                       |                          `undefined` | per-entry cache TTL override                      | stored as `ttlMs`; built-in cache dependency expects `ttl`, so verify behavior |
| `where`       | `RegExp` | function                          |                          `undefined` | validates the incoming param key                  | functions receive `(rawOrKey, ctx)`                                            |
| `key`         | function                                     |                               `null` | reverse serializer from model object to key       | used by `serializeParam()` and object input in `resolveParam()`                |
| `cacheKey`    | function                                     | `(raw) => \`${name}:${String(raw)}`` | builds the actual cache key                       | runs after reverse transform when applicable                                   |
| `aliases`     | string or string[]                           |                                 none | preferred alias field                             | first defined alias option wins                                                |
| `alias`       | string or string[]                           |                                 none | alias synonym                                     | only used if `aliases` is nullish                                              |
| `routeParams` | string or string[]                           |                                 none | alias synonym                                     | only used if earlier alias fields are nullish                                  |
| `routeParam`  | string or string[]                           |                                 none | alias synonym                                     | same rule                                                                      |
| `param`       | string or string[]                           |                                 none | alias synonym                                     | same rule                                                                      |
| `params`      | string or string[]                           |                                 none | alias synonym                                     | same rule                                                                      |
| `field`       | string or string[]                           |                                 none | alias synonym                                     | same rule                                                                      |

### **Alias precedence**

The code uses this precedence chain:

```js
opts.aliases ?? opts.alias ?? opts.routeParams ?? opts.routeParam ?? opts.param ?? opts.params ?? opts.field
```

That means these fields are **not merged** together.

> **Note**
> If you provide both `aliases` and `alias`, only `aliases` is read. The later alias fields are ignored because of nullish-coalescing precedence.

### **Return value**

The store instance itself.

That makes chaining possible:

```js
store
  .param("doc", loadDoc)
  .param("user", loadUser);
```

### **Throws / Errors**

`store.param()` throws when:

* `name` is empty after trimming
* `loader` is neither a function nor an object with a callable `.load`

### **Runtime environment**

General JavaScript runtime. Any environment requirements come from your loader function, not from the param registry itself.

---

### **Example A — Basic slug-based resolver**

```js
store.param("doc", async (slug) => {
  return {
    slug,
    title: `Document: ${slug}`,
  };
}, {
  alias: ["slug"],
  where: /^[a-z0-9-]+$/i,
  key: (doc) => doc.slug,
});
```

This gives you:

* canonical param name: `doc`
* route alias: `slug`
* slug validation
* object → slug reverse serialization

---

### **Example B — Custom cache target**

```js
const noHitCache = {
  get() {
    return undefined;
  },
  set(key, value) {
    console.log("stored", key, value);
  },
};

store.param("preview", async (id) => {
  return { id, preview: true };
}, {
  alias: ["previewId"],
  cache: noHitCache,
  cacheKey: (raw) => `preview:${raw}`,
});
```

This works because `resolveParam()` only requires synchronous `get`/`set` style behavior. It does **not** await cache methods.

---

### **Example C — Chained registration**

```js
store
  .param("doc", async (slug) => ({ slug }), {
    alias: ["slug"],
    key: (doc) => doc.slug,
  })
  .param("user", async (id) => ({ id: Number(id) }), {
    alias: ["userId"],
    where: /^\d+$/,
    key: (user) => user.id,
  });
```

---

## **4.4 `store.getParam(name)`**

### **Signature**

```js
store.getParam(name)
```

### **Purpose**

Returns the registered param entry for a canonical name **or alias**.

### **Parameters**

| Parameter | Type        | Required | Meaning                 |
| --------- | ----------- | -------- | ----------------------- |
| `name`    | string-like | Yes      | canonical name or alias |

### **Return value**

Either:

* the internal param entry object
* `undefined` if no matching param exists

### **Behavior notes**

* alias names are resolved before lookup
* the returned object is the live registry entry, not a cloned snapshot
* mutating the returned object changes future behavior

> **Warning**
> `getParam()` is introspection-friendly, but because it returns the live entry by reference, it can also be used to mutate the resolver contract. Treat the returned object as read-only unless you explicitly want to rewire behavior.

### **Example A — Read by canonical name**

```js
store.param("doc", async (slug) => ({ slug }), {
  alias: ["slug"],
  key: (doc) => doc.slug,
});

const entry = store.getParam("doc");

console.log(typeof entry.load); // "function"
console.log(typeof entry.key);  // "function"
```

### **Example B — Read by alias**

```js
const entry = store.getParam("slug");

console.log(entry === store.getParam("doc")); // true
```

---

## **4.5 `store.serializeParam(name, value)`**

### **Signature**

```js
store.serializeParam(name, value)
```

### **Purpose**

Reverse-transforms a model-like value into a route-safe value for URL generation.

### **Parameters**

| Parameter | Type        | Required | Meaning                       |
| --------- | ----------- | -------- | ----------------------------- |
| `name`    | string-like | Yes      | canonical param name or alias |
| `value`   | any         | Yes      | value to serialize            |

### **Return value**

One of:

* a primitive route-safe value
* `null`
* `undefined`

### **Behavior algorithm**

#### **Case 1 — No registered store rule exists**

If no param entry exists for `name`, the store intentionally **does not claim the param**. It tries object self-serialization in this order:

1. `value.toRouteKey()`
2. `value.getRouteKey()`
3. `value.toParam(name)`

If none of those apply, it returns `undefined`.

That `undefined` is a deliberate “let the router decide” signal.

#### **Case 2 — A param entry exists**

If an entry exists:

* `null` and `undefined` are returned as-is
* strings, numbers, and booleans are returned as-is
* objects are passed to `entry.key(value)` when `key` exists
* if `entry.key()` returns `null` or `undefined`, the method returns `undefined`
* if `entry.key()` throws, the method logs a warning and returns `undefined`

### **Throws / Errors**

`serializeParam()` itself catches errors only from `entry.key(value)`.

It does **not** catch exceptions thrown by:

* `value.toRouteKey()`
* `value.getRouteKey()`
* `value.toParam(name)`

when no store rule exists.

### **Runtime environment**

General JavaScript runtime.

---

### **Example A — Store-managed serialization**

```js
store.param("doc", async (slug) => ({ slug }), {
  alias: ["slug"],
  key: (doc) => doc.slug,
});

const doc = { slug: "getting-started" };

console.log(store.serializeParam("slug", doc));
// "getting-started"
```

---

### **Example B — Fallback to object self-serialization**

```js
const product = {
  sku: "ABC-123",
  toRouteKey() {
    return this.sku;
  },
};

console.log(store.serializeParam("product", product));
// "ABC-123"
```

Because no `product` param is registered, the store falls back to the object’s own route-key method.

---

### **Example C — No rule, no object hook**

```js
console.log(store.serializeParam("doc", { slug: "x" }));
// undefined, unless a matching param rule exists
```

This does **not** necessarily mean the value is invalid. It means the store chose not to serialize it and expects the caller or router to apply its own fallback rules.

---

## **4.6 `store.resolveParam(name, raw, ctx = {})`**

### **Signature**

```js
await store.resolveParam(name, raw, ctx = {})
```

### **Purpose**

Loads a param value into a model-like object and optionally caches the result.

### **Parameters**

| Parameter | Type        | Required | Meaning                                                     |
| --------- | ----------- | -------- | ----------------------------------------------------------- |
| `name`    | string-like | Yes      | canonical param name or alias                               |
| `raw`     | any         | Yes      | raw route param or model-like value                         |
| `ctx`     | object      | No       | arbitrary contextual object forwarded to `where` and `load` |

### **Return value**

A promise resolving to the loaded model or resolved value returned by the loader.

### **Behavior algorithm**

1. resolve alias → canonical name
2. throw if the name is invalid or not registered
3. if `raw` is an object and the entry has `key`, reverse-transform it first
4. validate with `where`
5. build a cache key using `cacheKey(key)`
6. if cache hit logic says the value exists, return `cache.get(k)`
7. otherwise call `await entry.load(key, ctx)`
8. if cache supports `set`, cache the model
9. return the model

### **Options used indirectly from registration**

| Registered field | Used here? | Effect                                                        |
| ---------------- | ---------- | ------------------------------------------------------------- |
| `load`           | Yes        | actually fetches / resolves the model                         |
| `where`          | Yes        | validates the incoming key                                    |
| `key`            | Yes        | reverse-transforms object input into a cacheable/loadable key |
| `cacheKey`       | Yes        | computes the storage key                                      |
| `cache`          | Yes        | provides hit checks and storage                               |
| `ttlMs`          | Yes        | forwarded during `cache.set()` as `{ ttlMs }`                 |

### **Throws / Errors**

`resolveParam()` throws or rejects when:

* the param name is empty
* no resolver is registered
* the `where` constraint fails
* `entry.key(raw)` throws while reverse-transforming object input
* the loader throws or rejects

### **Constraint behavior**

| `where` type | How it is applied         |
| ------------ | ------------------------- |
| `RegExp`     | `where.test(String(key))` |
| function     | `!!where(key, ctx)`       |
| missing      | validation is skipped     |

### **Cache behavior**

The method expects a **synchronous cache contract** for hits:

```js
cache.has(k)
cache.get(k)
cache.set(k, model, opts)
```

There is no `await` around those cache calls.

> **⚠️ Needs verification**
> The supplied `create-cache.js` snapshot does not visibly expose `.has()`. Because `resolveParam()` uses `.has()` for hit checks, built-in cache-backed param resolution should be verified against the exact runtime version you ship.

### **TTL override caveat**

`resolveParam()` forwards the per-entry TTL like this:

```js
cache.set(k, model, { ttlMs: entry.ttlMs })
```

The supplied `create-cache.js` facade visibly supports `ttl`, not `ttlMs`.

> **⚠️ Needs verification**
> A registered `ttlMs` override is part of the `Store.js` API contract, but the provided cache dependency snapshot does not clearly consume that option name. Default cache TTL still applies.

---

### **Example A — Resolve by alias**

```js
store.param("doc", async (slug) => {
  return { slug, title: `Document: ${slug}` };
}, {
  alias: ["slug"],
  where: /^[a-z0-9-]+$/i,
  key: (doc) => doc.slug,
});

const doc = await store.resolveParam("slug", "getting-started");

console.log(doc.title);
// "Document: getting-started"
```

---

### **Example B — Resolve from an object**

```js
store.param("user", async (id) => {
  return { id: Number(id), name: `User ${id}` };
}, {
  alias: ["userId"],
  where: /^\d+$/,
  key: (user) => user.id,
});

const user = await store.resolveParam("userId", { id: 42 });

console.log(user);
// { id: 42, name: "User 42" }
```

Because the raw input is an object and the entry has `key`, the store first reduces the object to `42`.

---

### **Example C — Constraint failure**

```js
store.param("doc", async (slug) => ({ slug }), {
  where: /^[a-z0-9-]+$/i,
});

try {
  await store.resolveParam("doc", "not/allowed");
} catch (error) {
  console.error(error.message);
  // "Param 'doc' failed constraint"
}
```

---

## **4.7 `store.paramMiddleware(paramName, paramField = paramName, opts = {})`**

### **Signature**

```js
store.paramMiddleware(paramName, paramField = paramName, opts = {})
```

### **Purpose**

Creates an async middleware function with an Express-like signature:

```js
(req, res, next) => { ... }
```

### **Parameters**

| Parameter    | Type        |     Default | Meaning                                                       |
| ------------ | ----------- | ----------: | ------------------------------------------------------------- |
| `paramName`  | string-like |           — | canonical param name registered with `store.param()`          |
| `paramField` | string-like | `paramName` | field name read from `req.params`                             |
| `opts`       | object      |        `{}` | extra values merged into the `ctx` passed to `resolveParam()` |

### **Return value**

An async middleware function.

### **Success behavior**

On success, the middleware:

1. reads `req.params[paramField]`
2. resolves the model through `store.resolveParam(paramName, raw, { req, res, ...opts })`
3. ensures `req.models` exists
4. writes the model to `req.models[paramName]`
5. replaces `req.params[paramField]` with the resolved model when `req.params` exists
6. calls `next()`

### **Error behavior**

On failure, the middleware calls:

```js
next(error)
```

### **Throws / Errors**

The generated middleware expects a valid `next` function. If `next` is missing or not callable, the middleware itself can fail when trying to continue the pipeline.

### **Runtime environment**

Express-like or Koa-style adapter environments that provide `req`, `res`, and `next`.

> **Warning**
> The middleware always replaces `req.params[paramField]` with the resolved model when `req.params` exists. There is no built-in option to preserve the raw string separately.

---

### **Example A — Route slug binding**

```js
store.param("doc", async (slug) => {
  return { slug, title: `Doc: ${slug}` };
}, {
  alias: ["slug"],
  key: (doc) => doc.slug,
});

const bindDoc = store.paramMiddleware("doc", "slug");
```

Inside a matching request, the middleware will place the resolved model at:

```js
req.models.doc
```

and will also replace:

```js
req.params.slug
```

with that model.

---

### **Example B — Inject extra context**

```js
const bindDoc = store.paramMiddleware("doc", "slug", {
  locale: "en",
  preview: true,
});
```

Your loader can then read those values from `ctx`:

```js
store.param("doc", async (slug, ctx) => {
  return {
    slug,
    locale: ctx.locale,
    preview: ctx.preview,
  };
});
```

---

## **4.8 Param-system edge cases and best practices**

### **Quick matrix**

| Situation                                     | Actual behavior                                                     | Best practice                                                                |
| --------------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `opts.cache` is `false`                       | resolves to `store.models` because falsy cache values default there | pass a custom no-op cache object if you truly want to avoid built-in caching |
| same alias is registered twice                | last registration wins                                              | keep alias ownership explicit                                                |
| `getParam()` result is mutated                | future resolution behavior changes immediately                      | treat registry entries as read-only                                          |
| `serializeParam()` returns `undefined`        | store declined to serialize; caller should fall back                | do not treat `undefined` as automatic failure                                |
| `resolveParam()` uses object input with `key` | object is reduced before validation and caching                     | make sure `key()` returns the real route key                                 |
| per-entry `ttlMs` is set                      | forwarded as `{ ttlMs }`, not `{ ttl }`                             | verify runtime support or rely on cache defaults                             |

> **Tip**
> The most predictable param setup is:
>
> * canonical name for the model type
> * alias matching the route parameter
> * `where` for validation
> * `key` for reverse serialization
> * explicit `cacheKey` for clarity

---

# **5. `store.vault` — Encrypted-at-Rest Storage**

## **5.1 What it is**

`store.vault` is a dedicated storage domain for values that should **not** live in normal app persistence.

It combines:

* an in-memory reactive cache
* optional unlocking with a passphrase or `CryptoKey`
* encrypted persistence through `idbPersistence()`
* throttled auto-save after changes
* manual lock, wipe, and save control

---

## **5.2 Vault member overview**

### **Methods**

| Member                         | Type         | Purpose                                         | Stable?                 |
| ------------------------------ | ------------ | ----------------------------------------------- | ----------------------- |
| `store.vault.isUnlocked()`     | method       | tells whether a crypto key is currently present | ✅ Confirmed             |
| `store.vault.unlock(secret)`   | async method | unlocks the vault and hydrates stored snapshot  | ✅ Confirmed             |
| `store.vault.lock(opts?)`      | method       | removes active key and optionally clears memory | ✅ Confirmed             |
| `store.vault.wipe()`           | async method | locks and clears persisted vault storage        | ✅ Confirmed             |
| `store.vault.saveNow()`        | async method | writes encrypted snapshot immediately           | ✅ Confirmed             |
| `store.vault.get(k, fb?)`      | method       | reads from internal vault cache                 | ✅ Confirmed with caveat |
| `store.vault.set(k, v, opts?)` | method       | writes into internal vault cache                | ✅ Confirmed             |
| `store.vault.has(k)`           | method       | delegated existence check                       | ⚠️ Needs verification   |
| `store.vault.select(k)`        | method       | returns reactive selector for a vault key       | ✅ Confirmed             |

### **Readable low-level properties**

| Property                 | Type               | Meaning                                                | Notes                               |
| ------------------------ | ------------------ | ------------------------------------------------------ | ----------------------------------- |
| `store.vault.key`        | string             | informational vault key label                          | not the actual persisted record key |
| `store.vault.throttleMs` | number             | throttle window used for auto-save scheduling          | set at construction time            |
| `store.vault.channel`    | string             | broadcast channel name forwarded to `idbPersistence()` | defaults to `${key}:bc`             |
| `store.vault.kdf`        | object             | passphrase derivation config                           | contains `salt` and `iterations`    |
| `store.vault.cache`      | raw cache instance | in-memory reactive cache used by the vault             | low-level escape hatch              |

> **Warning**
> These low-level properties are readable and mutable at runtime, but changing them after construction does **not** fully reconfigure the already-created persistence driver or throttled save function.

---

## **5.3 Default vault construction inside `store`**

The exported singleton creates the vault like this:

```js
this.vault = new EncryptedVault({
  key: "app_vault",
  throttleMs: 350,
  maxSize: 200,
});
```

So the default public values on `store.vault` are:

| Property         | Default                 |
| ---------------- | ----------------------- |
| `key`            | `"app_vault"`           |
| `throttleMs`     | `350`                   |
| `channel`        | `"app_vault:bc"`        |
| `kdf.salt`       | `"rawnode-store-vault"` |
| `kdf.iterations` | `150000`                |

---

## **5.4 `store.vault.isUnlocked()`**

### **Signature**

```js
store.vault.isUnlocked()
```

### **Return value**

`true` when the vault currently has a crypto key, otherwise `false`.

### **Side effects**

None.

### **Example A**

```js
console.log(store.vault.isUnlocked());
// false on a fresh boot
```

### **Example B**

```js
await store.vault.unlock("correct horse battery staple");
console.log(store.vault.isUnlocked());
// true
```

---

## **5.5 `store.vault.unlock(secret)`**

### **Signature**

```js
await store.vault.unlock(secret)
```

### **Purpose**

Unlocks the vault using either:

* a passphrase
* a `CryptoKey`

and then tries to hydrate the encrypted snapshot into memory.

### **Parameters**

| Parameter | Type                       | Required | Meaning                                     |
| --------- | -------------------------- | -------- | ------------------------------------------- |
| `secret`  | string-like or `CryptoKey` | Yes      | passphrase or previously derived crypto key |

### **Return value**

A promise resolving to `true` on completion.

### **Behavior**

When called, the vault:

1. validates that `secret` exists
2. uses it directly if it is a `CryptoKey`
3. otherwise derives an AES-GCM 256-bit key with PBKDF2
4. reads the persisted record under the key `"snapshot"`
5. hydrates the in-memory vault cache if a snapshot is found
6. subscribes to cache changes and schedules throttled saves

### **Passphrase KDF defaults**

| Field        | Default                 |
| ------------ | ----------------------- |
| `salt`       | `"rawnode-store-vault"` |
| `iterations` | `150000`                |
| `hash`       | `"SHA-256"`             |

### **Throws / Errors**

`unlock()` throws or rejects when:

* `secret` is missing
* passphrase-based key derivation runs in an environment without `window.crypto.subtle`
* WebCrypto operations fail during key derivation

### **Wrong key / corrupted data behavior**

`Store.js` intends to warn and clear memory if decryption fails.

However, the supplied `idbPersistence()` snapshot tends to resolve `null` on decode failures rather than throwing upward.

> **⚠️ Needs verification**
> In the provided dependency snapshot, a wrong passphrase may appear as “no snapshot restored” rather than a thrown error. The code comment in `Store.js` is more optimistic than the visible persistence-driver behavior.

### **Runtime environment**

Browser environment for passphrase-based unlock.

A direct `CryptoKey` path also depends on WebCrypto-related globals being available.

---

### **Example A — Passphrase unlock**

```js
await store.vault.unlock("correct horse battery staple");

store.vault.set("token", "abc123");
await store.vault.saveNow();
```

---

### **Example B — Unlock with a `CryptoKey`**

```js
const enc = new TextEncoder();

const baseKey = await crypto.subtle.importKey(
  "raw",
  enc.encode("my secret"),
  "PBKDF2",
  false,
  ["deriveKey"]
);

const key = await crypto.subtle.deriveKey(
  {
    name: "PBKDF2",
    salt: enc.encode("rawnode-store-vault"),
    iterations: 150000,
    hash: "SHA-256",
  },
  baseKey,
  { name: "AES-GCM", length: 256 },
  false,
  ["encrypt", "decrypt"]
);

await store.vault.unlock(key);
```

---

## **5.6 `store.vault.lock({ clearMemory = true } = {})`**

### **Signature**

```js
store.vault.lock({ clearMemory = true } = {})
```

### **Parameters**

| Option        | Type    | Default | Meaning                                                                 | Notes                                |
| ------------- | ------- | ------: | ----------------------------------------------------------------------- | ------------------------------------ |
| `clearMemory` | boolean |  `true` | whether to wipe the in-memory vault cache after removing the crypto key | does not affect persisted ciphertext |

### **Return value**

`undefined`

### **Behavior**

* unsubscribes the auto-save listener if active
* clears the active crypto key
* optionally clears the in-memory vault cache

### **Example A — Default lock**

```js
store.vault.lock();

console.log(store.vault.isUnlocked());
// false
```

### **Example B — Keep plaintext in memory**

```js
store.vault.lock({ clearMemory: false });

console.log(store.vault.isUnlocked());
// false
```

> **Warning**
> `clearMemory: false` removes the crypto key but leaves decrypted values in memory. This is convenient in some transitions, but it weakens the practical security boundary.

---

## **5.7 `store.vault.wipe()`**

### **Signature**

```js
await store.vault.wipe()
```

### **Purpose**

Locks the vault with memory clear and then clears the persistence driver.

### **Return value**

A promise resolving when the wipe completes.

### **Behavior**

Internally, this does:

```js
this.lock({ clearMemory: true });
await this._p.clear();
```

### **Important persistence caveat**

The supplied `idbPersistence().clear()` with no prefix clears the entire underlying store for that driver.

At the same time, the vault driver persists its snapshot under the fixed record key:

```js
"snapshot"
```

and `store.vault.key` is **not** used as that record key.

> **⚠️ Needs verification**
> In the supplied dependency snapshot, `wipe()` is broader than “delete one vault entry.” It clears the entire driver store used by that vault driver.

### **Example A — Full wipe**

```js
await store.vault.unlock("correct horse battery staple");
store.vault.set("token", "abc123");
await store.vault.saveNow();

await store.vault.wipe();

console.log(store.vault.isUnlocked());
// false
```

### **Example B — Wipe after failed recovery**

```js
try {
  await store.vault.unlock("old passphrase");
} catch (e) {
  console.error(e);
}

await store.vault.wipe();
```

---

## **5.8 `store.vault.saveNow()`**

### **Signature**

```js
await store.vault.saveNow()
```

### **Return value**

A promise resolving to:

* `true` when the vault is unlocked and the snapshot save was attempted
* `false` when the vault is locked

### **Behavior**

* serializes the in-memory vault cache
* stores that snapshot under the record key `"snapshot"`
* uses encrypted persistence via the configured driver

### **Example A — Save an unlocked vault**

```js
await store.vault.unlock("correct horse battery staple");
store.vault.set("token", "abc123");

const ok = await store.vault.saveNow();
console.log(ok); // true
```

### **Example B — Save while locked**

```js
store.vault.lock();

const ok = await store.vault.saveNow();
console.log(ok); // false
```

---

## **5.9 Vault passthroughs: `get`, `set`, `has`, `select`**

These methods delegate into `store.vault.cache`.

### **Reference table**

| Method   | Signature                      | Return value                    | Notes                                                          |
| -------- | ------------------------------ | ------------------------------- | -------------------------------------------------------------- |
| `get`    | `store.vault.get(k, fb?)`      | delegated read result           | fallback parameter is not honored by supplied cache dependency |
| `set`    | `store.vault.set(k, v, opts?)` | delegated cache `.set()` result | supplied cache dependency returns its raw cache API            |
| `has`    | `store.vault.has(k)`           | delegated `.has()` result       | needs verification                                             |
| `select` | `store.vault.select(k)`        | reactive selector               | same shape as raw cache selectors                              |

---

### **`store.vault.get(k, fb?)`**

#### **Signature**

```js
store.vault.get(k, fb)
```

#### **Important caveat**

`EncryptedVault.get()` forwards its second argument to the raw `createCache().get()` call, but the supplied `create-cache.js` implementation uses the second argument as an internal options slot, not as a fallback value.

> **⚠️ Needs verification**
> With the supplied dependency snapshot, `store.vault.get("missing", "fallback")` does **not** reliably behave like `store.cache.get()`.

#### **Example**

```js
console.log(store.vault.get("missing", "fallback"));
// likely undefined, not "fallback", with the supplied cache dependency
```

---

### **`store.vault.set(k, v, opts?)`**

#### **Signature**

```js
store.vault.set(k, v, opts)
```

#### **Return value**

Delegated from the raw vault cache.

With the supplied `create-cache.js` snapshot, that means `set()` returns the raw cache API object, not the vault object and not the stored value.

#### **Example A — Normal use**

```js
store.vault.set("token", "abc123");
```

#### **Example B — Observe delegated return value**

```js
const result = store.vault.set("token", "abc123");

console.log(result === store.vault.cache);
// true with the supplied create-cache implementation
```

> **Note**
> This is different from `store.cache.set()`, which returns the stored value.

---

### **`store.vault.has(k)`**

#### **Signature**

```js
store.vault.has(k)
```

#### **Status**

**⚠️ Needs verification**

Like the other `.has()`-dependent paths in this module, this assumes the underlying cache instance exposes `.has()`.

---

### **`store.vault.select(k)`**

#### **Signature**

```js
store.vault.select(k)
```

#### **Return value**

A reactive selector/accessor for the vault key.

#### **Example**

```js
const token = store.vault.select("token");

await store.vault.unlock("correct horse battery staple");
store.vault.set("token", "abc123");

console.log(token());
// "abc123"
```

---

## **5.10 Vault edge cases and best practices**

| Situation                                                           | Actual behavior                                                         | Best practice                                                          |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| vault is locked                                                     | `saveNow()` returns `false`                                             | unlock first                                                           |
| passphrase is wrong                                                 | restore may silently behave like “no snapshot” with the supplied driver | treat first unlock after key rotation as a recovery flow               |
| `lock({ clearMemory: false })` is used                              | decrypted data stays in memory                                          | reserve this for very controlled flows                                 |
| `store.vault.key` is changed after construction                     | existing driver configuration is not rebuilt                            | treat it as informational unless you are rebuilding the vault yourself |
| `store.vault.get(k, fallback)` is used                              | fallback is not reliably honored                                        | do your own `undefined` fallback in app code                           |
| `store.vault.set()` is chained like `store.vault.set(...).set(...)` | chaining continues on raw cache API, not on `store.vault`               | keep vault writes explicit                                             |

> **Warning**
> The vault is **not** a complete secret-management system. It is encrypted-at-rest state with in-memory plaintext while unlocked.

---

# **6. Remote Snapshot Persistence APIs**

## **6.1 What it is**

Remote snapshot persistence synchronizes the **persistent app cache** with a server over HTTP.

It does **not** operate on:

* `uiCache`
* `store.models`
* `store.vault`

Internally, `store.enableRemotePersistence()` creates a `RemoteSnapshotSync` instance around `store.appCache`.

---

## **6.2 Option surface**

### **Options for `store.enableRemotePersistence(opts = {})`**

| Option           | Type                    |                 Default | Meaning                                                      | Notes                                                        |
| ---------------- | ----------------------- | ----------------------: | ------------------------------------------------------------ | ------------------------------------------------------------ |
| `pullUrl`        | string                  | `"/api/store/snapshot"` | URL used for snapshot GET                                    | converted with `String(...)`                                 |
| `pushUrl`        | string                  |       same as `pullUrl` | URL used for snapshot PUT                                    | converted with `String(...)`                                 |
| `pullOnStart`    | boolean                 |                  `true` | whether to pull immediately after enabling                   | startup pull is async and non-blocking                       |
| `pushOnChange`   | boolean                 |                  `true` | whether to subscribe to cache changes and push automatically | throttled                                                    |
| `pushThrottleMs` | number                  |                  `1200` | throttle window for change-triggered push                    | integer-clamped                                              |
| `pushIntervalMs` | number                  |                     `0` | periodic push interval in ms                                 | `0` disables interval push                                   |
| `allow`          | array                   |                  `null` | allow-list for snapshot keys                                 | compared as raw key values, not string-normalized            |
| `deny`           | array                   |     `["errors", "old"]` | deny-list for snapshot keys                                  | mostly defensive because sync targets `appCache`             |
| `strategy`       | `"merge"` | `"replace"` |               `"merge"` | controls pull behavior                                       | `"replace"` hydrates; it does not clear unrelated local keys |
| `headers`        | object or function      |                    `{}` | extra request headers                                        | function is called per request with no arguments             |
| `credentials`    | string                  |         `"same-origin"` | fetch credentials mode                                       | passed directly to `fetch`                                   |

---

## **6.3 `store.enableRemotePersistence(opts = {})`**

### **Signature**

```js
store.enableRemotePersistence(opts = {})
```

### **Purpose**

Creates and starts the internal remote snapshot synchronizer.

### **Return value**

The store instance itself.

### **Behavior**

When called:

1. any existing remote-sync instance is stopped
2. a new `RemoteSnapshotSync` is created over `store.appCache`
3. `start()` is called immediately
4. the method returns `store`

### **What `start()` does**

Depending on options, the internal sync instance may:

* pull once immediately
* subscribe to all cache changes and push with throttling
* start an interval timer for periodic pushes

### **Error behavior**

`enableRemotePersistence()` itself does not throw for network failures.

However:

* startup pull failures are caught and logged internally
* startup interval push failures are caught and logged internally
* manual `pullRemoteSnapshot()` / `pushRemoteSnapshot()` calls can reject on fetch-level errors

### **Runtime environment**

Requires a `fetch`-capable environment.

---

### **Example A — Simple remote sync**

```js
store.enableRemotePersistence({
  pullUrl: "/api/store/snapshot",
  pushUrl: "/api/store/snapshot",
});
```

This enables:

* non-blocking startup pull
* push on change
* default merge strategy

---

### **Example B — Authenticated remote sync**

```js
store.enableRemotePersistence({
  pullUrl: "/api/me/store",
  pushUrl: "/api/me/store",
  headers() {
    return {
      "X-CSRF-TOKEN": window.csrfToken,
      "X-App-Version": "1.0.0",
    };
  },
  credentials: "same-origin",
  strategy: "replace",
});
```

---

### **Example C — Push on interval only**

```js
store.enableRemotePersistence({
  pullOnStart: false,
  pushOnChange: false,
  pushIntervalMs: 15000,
});
```

---

## **6.4 `store.disableRemotePersistence()`**

### **Signature**

```js
store.disableRemotePersistence()
```

### **Purpose**

Stops the current internal remote-sync instance and clears the reference.

### **Return value**

`undefined`

### **Behavior**

If remote persistence is active:

* unsubscribes the change listener
* clears the interval timer
* resets `store._remote` to `null`

### **What it does not do**

* it does not clear local state
* it does not clear server state
* it does not abort an already in-flight fetch request

### **Example A**

```js
store.enableRemotePersistence();
store.disableRemotePersistence();
```

### **Example B — Safe no-op style**

```js
store.disableRemotePersistence();
// does nothing harmful when no remote sync is active
```

---

## **6.5 `store.pullRemoteSnapshot()`**

### **Signature**

```js
await store.pullRemoteSnapshot()
```

### **Return value**

A promise resolving to:

* `false` when remote persistence is not enabled
* `false` when the HTTP response is non-OK
* `true` when the pull succeeds
* or rejecting if `fetch()` or a header function throws

### **Pull behavior**

The internal remote synchronizer:

1. skips when a pull is already in progress
2. performs `GET pullUrl`
3. parses JSON
4. filters entries through `allow` / `deny`
5. applies the result according to the strategy

### **Strategies**

| Strategy    | Actual behavior                 |
| ----------- | ------------------------------- |
| `"merge"`   | fills only missing local keys   |
| `"replace"` | calls `cache.hydrate(filtered)` |

> **Warning**
> `"replace"` is not a destructive full replace. It hydrates snapshot entries into the cache; it does not clear unrelated local keys first.

### **Merge-mode caveat**

Merge mode uses:

```js
this.cache.has(k)
```

to decide whether a key is already present locally.

> **⚠️ Needs verification**
> The supplied `create-cache.js` snapshot does not visibly expose `.has()`. Merge-mode behavior should be verified in your runtime.

### **Example A — Manual pull**

```js
store.enableRemotePersistence({
  pullOnStart: false,
});

const ok = await store.pullRemoteSnapshot();
console.log(ok);
```

### **Example B — Merge semantics**

```js
store.cache.set("theme", "dark");

store.enableRemotePersistence({
  pullOnStart: false,
  strategy: "merge",
});

await store.pullRemoteSnapshot();
// a remote "theme" entry will not overwrite the local one in merge mode
```

---

## **6.6 `store.pushRemoteSnapshot()`**

### **Signature**

```js
await store.pushRemoteSnapshot()
```

### **Return value**

A promise resolving to:

* `false` when remote persistence is not enabled
* `false` when the HTTP response is non-OK
* `true` when the push succeeds
* or rejecting if `fetch()` or a header function throws

### **Push behavior**

The internal remote synchronizer:

1. skips when a push is already in progress
2. serializes the app cache
3. filters the snapshot through `allow` / `deny`
4. performs `PUT pushUrl` with JSON payload

### **Example A — Manual push**

```js
store.enableRemotePersistence({
  pushOnChange: false,
});

store.cache.set("theme", "dark");

const ok = await store.pushRemoteSnapshot();
console.log(ok);
```

### **Example B — Restrict outbound keys**

```js
store.enableRemotePersistence({
  allow: ["user", "theme"],
});

await store.pushRemoteSnapshot();
```

Only entries matching the allow-list survive snapshot filtering.

---

## **6.7 Remote sync edge cases and best practices**

| Situation                           | Actual behavior                                               | Best practice                                    |
| ----------------------------------- | ------------------------------------------------------------- | ------------------------------------------------ |
| remote sync is enabled twice        | previous instance is stopped before new one starts            | re-enable deliberately when changing config      |
| `headers` is a function that throws | manual pull/push rejects                                      | keep header functions side-effect free           |
| keys are non-strings                | allow/deny lists compare raw values, not `String(key)`        | use exact key types in allow/deny                |
| strategy is `"replace"`             | snapshot hydrates over local cache, does not clear everything | clear manually if you need true mirror semantics |
| network returns non-OK              | methods resolve `false`                                       | handle false as a soft failure path              |
| fetch throws                        | manual methods reject                                         | wrap manual sync calls in `try/catch`            |

> **Tip**
> For most apps, the cleanest preset is:
>
> * `pullOnStart: true`
> * `pushOnChange: true`
> * `pushThrottleMs: 1200`
> * `strategy: "merge"`

That gives you safe, optimistic startup without aggressively overwriting local app state.

---

# **7. Live Sync API**

## **7.1 What it is**

`store.enableLiveSync()` connects `store.appCache` to a `RawNode.Live` room through the shared `attachLiveSyncedCache()` dependency.

Unlike remote snapshot sync, live sync is:

* **event-based**, not snapshot-based
* **realtime-ish**, not periodic
* **detachable** via the returned handle
* **external-handle driven**, not stored on `store._remote`

---

## **7.2 Option surface**

`store.enableLiveSync(opts = {})` reads some options itself and forwards the rest to `attachLiveSyncedCache()`.

### **Store-level wrapper behavior**

| Option        | Read by `store.enableLiveSync()`? |             Default | Meaning                                       |
| ------------- | --------------------------------- | ------------------: | --------------------------------------------- |
| `room`        | Yes                               |             `"app"` | room name passed to the dependency            |
| `allow`       | Yes                               | `["user", "theme"]` | computed by the wrapper, but see caveat below |
| any other key | forwarded                         |                   — | passed through to `attachLiveSyncedCache()`   |

### **Dependency-level recognized options**

| Option      | Read by `attachLiveSyncedCache()`? |           Default | Meaning                          |
| ----------- | ---------------------------------- | ----------------: | -------------------------------- |
| `room`      | Yes                                | `"state:default"` | room name                        |
| `event`     | Yes                                |  `"cache:update"` | event name used for room traffic |
| `allowKeys` | Yes                                |            `null` | allow-list for key names         |
| `denyKeys`  | Yes                                |            `null` | deny-list for key names          |

### **Important filter caveat**

The wrapper computes an `allow` array, but the supplied `attachLiveSyncedCache()` implementation reads:

* `allowKeys`
* `denyKeys`

not `allow`.

> **⚠️ Needs verification**
> The intended safe default is clear, but the supplied dependency snapshot does not consume the wrapper’s `allow` field. In practice, use `allowKeys` and `denyKeys` explicitly.

---

## **7.3 `store.enableLiveSync(opts = {})`**

### **Signature**

```js
const handle = store.enableLiveSync(opts = {})
```

### **Purpose**

Attaches the persistent app cache to a RawNode.Live room and returns a detach handle.

### **Return value**

The return value from `attachLiveSyncedCache()`.

With the supplied dependency snapshot, that is an object shaped like:

```js
{
  detach() {}
}
```

### **Runtime environment**

Requires:

* `globalThis.RawNode?.Live`
* a live object exposing `room(name)`
* a room object exposing `.on()`, `.off()`, and `.emit()`

If `RawNode.Live` is not available, the dependency logs a warning and returns a no-op detach handle.

### **Behavior**

The live-sync adapter:

1. connects to a room
2. subscribes to remote patch events
3. subscribes to local cache changes
4. publishes local events into the room
5. ignores self-originated patches using a random `originId`
6. applies supported remote patch types back into the cache

### **Supported remote patch types**

The dependency applies remote patches for:

* `"set"`
* `"delete"`
* `"clear"`

---

### **Example A — Minimal live sync**

```js
const live = store.enableLiveSync({
  room: "app",
  allowKeys: ["user", "theme"],
});

// later
live.detach();
```

---

### **Example B — Custom event name**

```js
const live = store.enableLiveSync({
  room: "dashboard",
  event: "dashboard:cache",
  allowKeys: ["theme"],
});
```

Because unknown options are forwarded, the dependency can still read `event`.

---

### **Example C — No-op handle when RawNode.Live is unavailable**

```js
const live = store.enableLiveSync({
  room: "app",
});

live.detach(); // safe even if live sync was disabled internally
```

---

## **7.4 Detach handle**

### **Signature**

```js
handle.detach()
```

### **Purpose**

Stops local cache publishing and unsubscribes from room events.

### **Return value**

`undefined`

### **Behavior**

The dependency tries to:

* unsubscribe from the cache
* remove the room event listener

and swallows detach-time errors.

### **Example**

```js
const handle = store.enableLiveSync({
  room: "app",
  allowKeys: ["user"],
});

handle.detach();
```

---

## **7.5 Confirmed live-sync caveats from the supplied dependency code**

This section is especially important.

### **1. Update events are not applied remotely**

The dependency publishes local events using `evt.type`.

With the supplied `create-cache.js` snapshot, local cache subscriptions can emit:

* `set`
* `update`
* `delete`
* `revalidate`
* `miss`

But the remote patch applier only handles:

* `set`
* `delete`
* `clear`

That means a published `"update"` patch is ignored on the receiving side.

> **⚠️ Needs verification**
> With the supplied dependency snapshots, existing-key updates may not propagate correctly across live sync unless your runtime emits `"set"` instead of `"update"` for those writes.

---

### **2. Clear events and allow-lists interact awkwardly**

Remote patch application always calls `shouldSync(key)`.

For `clear` patches, `key` may be `undefined`. When an allow-list exists, `shouldSync("undefined")` can cause the clear patch to be dropped.

> **Warning**
> Filtered live-sync configurations may unintentionally suppress remote `clear` events.

---

### **3. Metadata is not reliably preserved**

The dependency prefers `cache.subscribeAll()` if present, otherwise falls back to `cache.subscribe("*", publish)`.

The supplied `create-cache.js` snapshot does **not** visibly expose `subscribeAll()`, and its visible `subscribe()` payloads do not include rich per-write metadata for ordinary set/update events.

That means remote patch replay is primarily value-oriented, not metadata-oriented.

---

### **4. Repeated `enableLiveSync()` calls can stack sessions**

Unlike remote snapshot sync, `store.enableLiveSync()` does **not** keep an internal live-sync handle.

So this:

```js
store.enableLiveSync({ room: "a" });
store.enableLiveSync({ room: "b" });
```

creates two independent live-sync attachments unless you manually detach the first one.

> **Tip**
> Hold onto the returned handle and detach it before enabling another live-sync session.

---

## **7.6 Live sync edge cases and best practices**

| Situation                              | Actual behavior                             | Best practice                                                   |
| -------------------------------------- | ------------------------------------------- | --------------------------------------------------------------- |
| `RawNode.Live` is missing              | warning + no-op handle                      | treat live sync as optional infrastructure                      |
| you use `allow` instead of `allowKeys` | supplied dependency ignores it              | prefer `allowKeys` / `denyKeys` explicitly                      |
| you call `enableLiveSync()` repeatedly | sessions can stack                          | keep and reuse one handle                                       |
| existing key is updated                | remote side may ignore `"update"` patches   | verify against your runtime and consider forcing full set flows |
| you need strong replay semantics       | live sync is patch-oriented and best-effort | combine with remote snapshot sync for recovery/bootstrap        |

---

# **8. Performance Notes for the Advanced APIs**

These advanced surfaces are powerful, but each one introduces its own runtime cost.

## **Param APIs**

* `resolveParam()` is as fast as your loader and cache contract
* cache hit paths are synchronous
* loader paths are fully async
* expensive `where` checks or heavy `cacheKey()` logic sit on the hot resolution path

## **Vault**

* passphrase unlock pays PBKDF2 cost up front
* each write can trigger throttled save scheduling
* snapshot persistence serializes the entire in-memory vault cache, not just one changed key

## **Remote snapshot sync**

* push serializes the entire app snapshot
* pull parses the full remote snapshot JSON
* change-triggered push is throttled, which is good for bursty writes
* interval push adds predictable background network activity

## **Live sync**

* every subscribed local change may generate a room event
* repeated attachments multiply listeners
* patch-level sync is lighter than full snapshot sync, but it is also less authoritative

> **Tip**
> Use the advanced APIs selectively:
>
> * params for route-bound data
> * vault for genuinely sensitive persisted values
> * remote snapshot sync for recovery/bootstrap/state continuity
> * live sync for low-latency collaboration or preference propagation

---

# **9. Security & Safety Notes**

## **Vault security boundary**

The vault protects data **at rest**, not against active script execution.

That means:

* ciphertext is safer on disk
* plaintext still exists in memory while unlocked
* `lock({ clearMemory: false })` leaves plaintext in memory
* XSS still defeats the vault in practice

## **Remote snapshot trust boundary**

Remote snapshot sync assumes the server returns compatible snapshot JSON.

This module does **not**:

* validate application schemas
* deep-merge nested values safely
* sandbox server-provided data

Treat the remote endpoint as part of your application’s trust boundary.

## **Live sync trust boundary**

Live sync applies incoming patches from the configured room. That means:

* room membership and authorization matter
* patch events are operational data, not just “notifications”
* a malicious or misconfigured room sender can affect app cache state

## **Param loaders execute arbitrary app code**

A param loader is just a function. It can:

* fetch network data
* read global state
* throw errors
* mutate things outside the store

Keep loaders disciplined and deterministic when possible.

---

# **10. Summary**

The advanced surface of `Store.js` gives the module its real range.

### **Param APIs**

Use them when route strings should become validated, cached model objects and when model objects should serialize cleanly back into route params.

### **Vault**

Use it when a subset of client-side state deserves encrypted-at-rest treatment and explicit unlock/lock control.

### **Remote snapshot sync**

Use it when persistent app state should survive beyond one local browser session and reconcile with a server endpoint.

### **Live sync**

Use it when low-latency patch propagation matters and `RawNode.Live` infrastructure is available.

Just as importantly, the code reveals several precision caveats you should design around:

* cache `.has()` expectations need verification against the supplied cache dependency
* per-param `ttlMs` does not line up cleanly with the visible cache API
* vault persistence uses a fixed `"snapshot"` key and broad clear semantics
* live sync’s provided dependency snapshot has filter and event-type mismatches you should verify before relying on it for critical state propagation

That is exactly why this chapter exists: these APIs are powerful, but they deserve to be used with full awareness of their true runtime contract.

---

Reply: **“Begin Chapter 6”** to continue.

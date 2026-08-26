# **RawNode Reactive — `core/Model.js` Documentation**

## **CHAPTER 5 — Configuration & Options Deep Dive**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`Model.js` is highly usable with only one required subclass setting:

```js
static endpoint = "/api/your-resource";
```

But the module becomes much more powerful once you understand its full configuration surface.

This chapter explains every confirmed configuration layer in the file:

* static subclass properties
* identity-map settings
* cache and store contracts
* method option objects
* computed defaults
* recommended presets for real projects

The goal is simple: help you design model subclasses that are **predictable**, **maintainable**, and **well-matched to your API and runtime**.

---

# **2. Configuration Philosophy**

`Model.js` uses a very specific configuration style.

## **2.1 Most configuration is class-level**

You do not usually pass giant config objects into constructors.

Instead, you define a subclass:

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}
```

That subclass then becomes the canonical definition of:

* where the data lives
* how the model identifies records
* how routes serialize records
* which cache/store layer it uses
* how requests are made
* whether instances are proxy-backed

This is deliberate. It keeps model behavior stable and discoverable.

---

## **2.2 Defaults are small, but meaningful**

The file ships with sensible defaults:

* `primaryKey = "id"`
* `cachePrefix = "model"`
* `useProxy = true`
* identity mapping enabled
* identity cache subscriptions enabled
* dirty-preserving hydration enabled

That means a minimal subclass works immediately for common JSON CRUD APIs.

---

## **2.3 The module expects JSON-like data**

This affects nearly every configuration decision:

* cloning strategy
* cache payload shape
* dirty tracking
* request serialization
* `toJSON()` output
* route-key mapping

`Model.js` is optimized for **API records**, not arbitrary object graphs.

---

## **2.4 The core rule never changes**

> **The cache stores raw data.
> Live model instances are created from that raw data.**

Everything in this chapter supports that rule.

---

# **3. All Confirmed Configuration Surfaces**

## **3.1 Static Subclass Properties**

| Property       | Type               |                 Default | Used By                                                                | Why It Matters                     |
| -------------- | ------------------ | ----------------------: | ---------------------------------------------------------------------- | ---------------------------------- |
| `type`         | `string \| null`   |                  `null` | `modelName()`, cache keys, logs                                        | Stable logical model name override |
| `endpoint`     | `string`           |                    `''` | `indexUrl()`, `showUrl()`, fetch lifecycle                             | Required for network-backed usage  |
| `primaryKey`   | `string`           |                  `'id'` | `pk()`, instance `id()`, cache identity                                | Canonical record identity          |
| `routeKeyName` | `string \| null`   |                  `null` | `rk()`, routing, `findByRouteKey()`, `save()`, `refresh()`, `delete()` | Public URL identity                |
| `cachePrefix`  | `string`           |               `'model'` | cache keys, route-index keys                                           | Namespace isolation                |
| `cacheTtlMs`   | `number \| null`   |                  `null` | `upsert()`, `find()`, `list()`, `commit()`                             | Per-record TTL metadata            |
| `useProxy`     | `boolean`          |                  `true` | constructor behavior                                                   | Proxy-backed property ergonomics   |
| `store`        | `object`           | imported `defaultStore` | `getStore()`, `getCache()`, `bindParam()`                              | Store integration point            |
| `cache`        | `object \| null`   |                  `null` | `getCache()`                                                           | Direct cache override              |
| `fetcher`      | `function \| null` |                  `null` | `request()`                                                            | Full request override              |

---

## **3.2 Identity Configuration Surface**

`Model.identity(...)` accepts either a boolean or an options object.

| Option          | Type      | Default | Purpose                                                |
| --------------- | --------- | ------: | ------------------------------------------------------ |
| `enabled`       | `boolean` |  `true` | Turn identity reuse on/off                             |
| `subscribe`     | `boolean` |  `true` | Attach cache subscriptions for live instance hydration |
| `preserveDirty` | `boolean` |  `true` | Preserve dirty fields during identity hydration        |

---

## **3.3 Per-Method Options Objects**

| API                                | Option Surface                                                     |
| ---------------------------------- | ------------------------------------------------------------------ |
| `upsert(raw, { ttlMs })`           | cache TTL hint                                                     |
| `find(id, opts)`                   | `force`, `signal`, `headers`, `ttlMs`                              |
| `findByRouteKey(routeValue, opts)` | `force`, `signal`, `headers`, `ttlMs`                              |
| `list(params, opts)`               | `signal`, `headers`, `ttlMs`                                       |
| `request(method, url, opts)`       | `body`, `headers`, `credentials`, `signal`                         |
| `commit({ ttlMs })`                | cache TTL hint                                                     |
| `refresh(opts)`                    | forwards to `findByRouteKey()`; default force behavior is computed |
| `save(opts)`                       | `method`, `url`, `headers`, `signal`                               |
| `delete(opts)`                     | `url`, `headers`, `signal`                                         |
| `bindParam(paramName, opts)`       | `routeParam`, `alias`, `field`, `where`, `ttlMs`                   |

---

## **3.4 External Contracts the Module Relies On**

`Model.js` does not implement everything itself. It relies on three external contracts.

### **Contract A — Cache**

The active cache should expose some or all of:

* `get(key)`
* `set(key, value, meta?)`
* `del(key)`
* `has(key)`
* `select(key)`
* `subscribe(pattern, fn)`

### **Contract B — Store**

The active store should expose:

* `models` or `cache`
* `param(...)` for `bindParam()`

### **Contract C — Transport**

Remote operations require either:

* a global `fetch()`
* or a custom `static fetcher`

---

# **4. Static Property Deep Dive**

---

## **4.1 `type`: stable logical model naming**

### **Default**

```js
null
```

### **Computed fallback**

`modelName()` resolves in this order:

1. `this.type`
2. `this.name`
3. `"Model"`

### **Why it matters**

`type` influences:

* cache key names
* route index key names
* warning prefixes such as `[Model:Doc]`

### **Recommended use**

Set `type` when:

* your class name may change during minification or bundling
* your class name is too generic
* multiple modules should share a stable semantic name

### **Example**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static type = "Document";
  static endpoint = "/api/docs";
}

console.log(Doc.modelName());     // "Document"
console.log(Doc.cacheKey(5));     // "model:Document:5"
```

### **Best practice**

For app code, using the class name is usually enough. For shared libraries or long-lived caches, explicit `type` is cleaner.

---

## **4.2 `endpoint`: the only truly required network setting**

### **Default**

```js
''
```

### **Used by**

* `indexUrl()`
* `showUrl()`
* `find()`
* `findByRouteKey()`
* `list()`
* `save()`
* `delete()`
* common `refresh()` flows

### **Why it matters**

Without `endpoint`, `indexUrl()` throws:

```js
[Model:<Name>] static endpoint is required
```

### **Example**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
}
```

### **Normalization**

Trailing slashes are removed by `indexUrl()`.

```js
class Doc extends Model {
  static endpoint = "/api/docs/";
}

console.log(Doc.indexUrl()); // "/api/docs"
```

### **Best practice**

Set `endpoint` to the **collection URL**, not the item URL.

Good:

```js
static endpoint = "/api/docs";
```

Bad:

```js
static endpoint = "/api/docs/:id";
```

> **Warning**
> `showUrl(key)` builds item URLs by appending the encoded key to `indexUrl()`. The base endpoint should therefore represent the collection, not a templated item route.

---

## **4.3 `primaryKey`: canonical record identity**

### **Default**

```js
'id'
```

### **Used by**

* `pk()`
* `id()`
* `_extractId(...)`
* raw cache keys
* identity-map keys
* delete cache cleanup
* existence inference in the constructor

### **Example**

```js
import { Model } from "./Model.js";

class AuditLog extends Model {
  static endpoint = "/api/audit-logs";
  static primaryKey = "uuid";
}

const log = new AuditLog({ uuid: "abc-123" });
console.log(log.id()); // "abc-123"
```

### **Best practice**

Use the exact field your API treats as the canonical internal ID.

Typical candidates:

* `id`
* `uuid`
* `document_id`

Avoid using a mutable public slug as the primary key unless it is genuinely the canonical record identifier.

---

## **4.4 `routeKeyName`: public routing identity**

### **Default**

```js
null
```

### **Computed fallback**

`rk()` returns:

```js
this.routeKeyName || this.pk()
```

### **Used by**

* `routeKey()`
* `getRouteKey()`
* `toRouteKey()`
* `_extractRouteKey(...)`
* route-index cache entries
* `findByRouteKey()`
* `save()`, `refresh()`, and `delete()` URL resolution
* `bindParam()` default route field choice

### **Example — slug routing**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static primaryKey = "id";
  static routeKeyName = "slug";
}

const doc = new Doc({ id: 10, slug: "intro" }, { exists: true });

console.log(doc.id());          // 10
console.log(doc.routeKey());    // "intro"
console.log(doc.toRouteKey());  // "intro"
```

### **Best practice**

Use `routeKeyName` when:

* routes should use `slug`, not `id`
* reverse routing should serialize models as user-facing keys
* the same API endpoint supports slug-based item lookup

> **Warning**
> Existing-record operations use `getRouteKey()` for URL construction. If `routeKeyName` points at a mutable field and you change it locally before `save()` or `delete()`, the target URL changes too.

---

## **4.5 `cachePrefix`: cache namespace isolation**

### **Default**

```js
'model'
```

### **Used by**

* `cacheKey(id)`
* `routeIndexKey(routeValue)`

### **Generated shapes**

```js
model:Doc:5
model:Doc:route:intro-to-rawnode
```

### **Example**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static cachePrefix = "entity";
}

console.log(Doc.cacheKey(7));                // "entity:Doc:7"
console.log(Doc.routeIndexKey("intro"));     // "entity:Doc:route:intro"
```

### **Best practice**

Use a custom prefix when:

* multiple apps share the same persistent cache backend
* you want explicit separation between app domains
* debugging cache snapshots becomes easier with clearer prefixes

---

## **4.6 `cacheTtlMs`: per-record TTL metadata**

### **Default**

```js
null
```

### **Used by**

* `upsert(...)`
* `find(..., { ttlMs })`
* `list(..., { ttlMs })`
* `commit({ ttlMs })`

### **Exact precedence**

When raw data is written by `upsert()`, TTL metadata is attached only when:

```js
ttlMs != null || this.cacheTtlMs != null
```

If attached, the actual value is:

```js
Number(ttlMs ?? this.cacheTtlMs)
```

### **Example**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static cacheTtlMs = 60_000; // 1 minute
}
```

### **Best practice**

Use `cacheTtlMs` when:

* records should age out faster than the cache’s own default
* one model type is particularly volatile
* you want model-local cache behavior instead of relying only on global cache settings

> **Note**
> `cacheTtlMs` does not implement expiration itself. It passes TTL metadata into the configured cache. Actual expiration behavior depends on that cache implementation.

---

## **4.7 `useProxy`: ergonomic vs explicit instance access**

### **Default**

```js
true
```

### **Used by**

The constructor.

### **Behavior**

When true, instances are returned as Proxy wrappers that allow:

* `doc.title`
* `doc.slug = "new-slug"`
* `"title" in doc`

When false, attributes are accessed explicitly:

* `doc.get("title")`
* `doc.set("slug", "new-slug")`

### **Example — default proxy mode**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = new Doc({ title: "Hello" });
console.log(doc.title); // "Hello"
```

### **Example — explicit mode**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static useProxy = false;
}

const doc = new Doc({ title: "Hello" });
console.log(doc.title);        // undefined
console.log(doc.get("title")); // "Hello"
```

### **Best practice**

Use proxy mode for:

* template-facing code
* ergonomic UI logic
* small to medium applications where the magic is welcome

Disable proxy mode for:

* highly explicit codebases
* test-heavy environments that dislike Proxy behavior
* scenarios where returned `this` values must behave predictably without proxy caveats

> **Important**
> In proxy mode, instance methods return the raw underlying instance, not the outer Proxy wrapper. That is the main reason some teams prefer `useProxy = false` in stricter codebases.

---

## **4.8 `store`: global model/store bridge**

### **Default**

```js
defaultStore
```

### **Used by**

* `getStore()`
* `getCache()`
* `bindParam()`

### **What the provided `Store.js` gives you by default**

In the provided `Store.js`, the default exported `store` includes:

* `models` cache
* `cache`
* `param(...)`
* model-friendly parameter serialization and resolution helpers

Its `models` cache is created with:

* `maxSize: 500`
* `ttl: 10 * 60 * 1000`
* `persist: true`
* `persistKey: 'app_models'`
* `broadcast: true`

That means the default model environment is already designed for:

* cached record reuse
* persistence
* cross-tab broadcast

### **Example — custom store**

```js
import { Model } from "./Model.js";
import { store as appStore } from "./Store.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static store = appStore;
}
```

### **Best practice**

Use a custom `store` when:

* your app has more than one store instance
* a module/plugin has its own state domain
* tests need isolated model/store behavior

---

## **4.9 `cache`: direct cache override**

### **Default**

```js
null
```

### **Resolution order**

`getCache()` returns:

1. `this.cache`
2. `this.getStore().models`
3. `this.getStore().cache`

### **Why it matters**

`cache` lets one model opt out of the default store’s cache selection without replacing the entire store.

### **Minimal compatible cache shape**

For full model functionality, a cache should ideally support:

| Cache Method | Needed For                                             |
| ------------ | ------------------------------------------------------ |
| `get`        | `peek()`, route-index lookup, identity hydration reads |
| `set`        | `upsert()`, route-index writes, `commit()`             |
| `del`        | `delete()` cleanup                                     |
| `has`        | some cache strategies and Store integration patterns   |
| `select`     | `Model.select()`                                       |
| `subscribe`  | identity auto-hydration                                |

### **Example — dedicated in-memory cache**

```js
import { Model } from "./Model.js";

const memoryCache = {
  map: new Map(),

  get(key) {
    return this.map.get(key);
  },

  set(key, value) {
    this.map.set(key, value);
    return value;
  },

  del(key) {
    this.map.delete(key);
  },

  has(key) {
    return this.map.has(key);
  },

  select(key) {
    return () => this.map.get(key);
  },

  subscribe() {
    return () => {};
  }
};

class EphemeralDoc extends Model {
  static endpoint = "/api/docs";
  static cache = memoryCache;
}
```

### **Best practice**

Use a direct `cache` override when:

* the model should not persist into the global app cache
* the model needs specialized TTL or storage behavior
* tests need deterministic isolation

---

## **4.10 `fetcher`: transport override point**

### **Default**

```js
null
```

### **Contract**

The custom fetcher is called as:

```js
(method, url, opts) => Promise<any>
```

### **What changes when you provide it**

When `fetcher` is a function, `Model.request()` immediately returns:

```js
this.fetcher(method, url, opts)
```

That means the built-in request behavior is bypassed:

* no automatic `fetch()` call
* no automatic JSON serialization
* no automatic JSON/text response parsing
* no automatic `HttpError` wrapping

### **Example — custom JSON fetcher**

```js
import { Model, HttpError } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";

  static fetcher = async (method, url, opts = {}) => {
    const headers = {
      "Accept": "application/json",
      ...(opts.headers || {})
    };

    let body = opts.body;
    if (body != null && !(body instanceof FormData)) {
      headers["Content-Type"] = headers["Content-Type"] || "application/json";
      body = typeof body === "string" ? body : JSON.stringify(body);
    }

    const res = await fetch(url, {
      method,
      headers,
      body,
      credentials: opts.credentials || "same-origin",
      signal: opts.signal
    });

    const payload = await res.json().catch(() => null);

    if (!res.ok) {
      throw new HttpError(res.status, payload?.message || res.statusText, payload);
    }

    return payload;
  };
}
```

### **Best practice**

Use a custom `fetcher` when:

* you need custom auth headers
* SSR or non-browser transports require a different request layer
* you want total control over retries, parsing, or errors

> **Warning**
> A custom fetcher is powerful, but it also makes you responsible for preserving consistent behavior across `find()`, `list()`, `save()`, and `delete()`.

---

# **5. Identity Configuration Deep Dive**

Identity configuration deserves its own section because it heavily influences runtime behavior.

---

## **5.1 Default identity behavior**

The first time identity state is needed for a subclass, the file creates:

```js
{
  enabled: true,
  subscribe: true,
  preserveDirty: true
}
```

It also creates per-subclass storage for:

* live instances
* unsubscribe callbacks

---

## **5.2 Parent-to-child inheritance behavior**

Identity config is copied from the parent class the first time a subclass initializes its own identity state.

That means this pattern works:

```js
import { Model } from "./Model.js";

class BaseApiModel extends Model {}
BaseApiModel.identity({ enabled: true, subscribe: true, preserveDirty: true });

class Doc extends BaseApiModel {
  static endpoint = "/api/docs";
}

class AuditLog extends BaseApiModel {
  static endpoint = "/api/audit-logs";
}
```

Each subclass gets its own maps, but begins with copied identity config.

### **Why this matters**

It makes a shared base model very practical.

---

## **5.3 Boolean shorthand**

```js
Doc.identity(true);
Doc.identity(false);
```

This only changes `enabled`.

It does **not** touch `subscribe` or `preserveDirty`.

---

## **5.4 Object form**

```js
Doc.identity({
  enabled: true,
  subscribe: false,
  preserveDirty: false
});
```

This updates only the keys you provide.

---

## **5.5 Recommended identity presets**

### **Preset A — Default editorial / form-friendly**

Best for records that users can edit locally.

```js
Doc.identity({
  enabled: true,
  subscribe: true,
  preserveDirty: true
});
```

Why:

* shared live instance
* cache-driven updates
* local unsaved edits are preserved

---

### **Preset B — Read-heavy live dashboards**

Best when records refresh often and local edits are rare or irrelevant.

```js
Metric.identity({
  enabled: true,
  subscribe: true,
  preserveDirty: false
});
```

Why:

* one live instance per key
* freshest cache state always wins
* fewer surprises from partial dirty preservation

---

### **Preset C — Low-overhead batch readers**

Best for one-shot fetch/transform flows.

```js
AuditLog.identity({
  enabled: false
});
```

Why:

* no shared live object reuse
* no identity subscriptions
* each materialization becomes a fresh object

---

### **Preset D — Shared identity without cache subscriptions**

Best when you want reuse, but do not want live subscription fan-out.

```js
Doc.identity({
  enabled: true,
  subscribe: false,
  preserveDirty: true
});
```

Why:

* repeated `from()` calls still reuse the same object
* cache changes do not auto-hydrate that object

> **Tip**
> `subscribe: false` can be a good middle ground when identity reuse is helpful, but automatic cache-driven hydration is unnecessary.

---

# **6. Method Option Objects: Exact Defaults and Meanings**

This section documents every options object the file accepts.

---

## **6.1 `upsert(raw, { ttlMs } = {})`**

| Option  | Type                  |     Default | Meaning               | Notes                                       |
| ------- | --------------------- | ----------: | --------------------- | ------------------------------------------- |
| `ttlMs` | `number \| undefined` | `undefined` | Per-call TTL metadata | Wins over `static cacheTtlMs` when provided |

### **Computed behavior**

TTL metadata is included only when either:

* `ttlMs != null`
* or `static cacheTtlMs != null`

### **Example**

```js
Doc.upsert({ id: 1, title: "Hello" }, { ttlMs: 15_000 });
```

---

## **6.2 `find(id, opts = {})`**

| Option    | Type                       |     Default | Meaning                                    | Notes                               |
| --------- | -------------------------- | ----------: | ------------------------------------------ | ----------------------------------- |
| `force`   | `boolean`                  |     `false` | Skip cache-first return path               | Still uses in-flight de-duplication |
| `signal`  | `AbortSignal \| undefined` | `undefined` | Request cancellation                       | Passed to `request()`               |
| `headers` | `object \| undefined`      | `undefined` | Extra request headers                      | Passed to `request()`               |
| `ttlMs`   | `number \| undefined`      | `undefined` | TTL metadata for the resulting cache write | Passed to `upsert()`                |

### **Computed behavior**

* without `force`, cached hits return immediately
* if a same-key request is already pending, the same promise is reused

### **Example**

```js
const doc = await Doc.find(1, {
  force: true,
  ttlMs: 30_000,
  headers: { "Accept": "application/json" }
});
```

---

## **6.3 `findByRouteKey(routeValue, opts = {})`**

Same option shape as `find()`.

| Option    | Type                       |     Default | Meaning                                |
| --------- | -------------------------- | ----------: | -------------------------------------- |
| `force`   | `boolean`                  |     `false` | Ignore route-index cache short-circuit |
| `signal`  | `AbortSignal \| undefined` | `undefined` | Request cancellation                   |
| `headers` | `object \| undefined`      | `undefined` | Extra request headers                  |
| `ttlMs`   | `number \| undefined`      | `undefined` | TTL metadata for cache writes          |

### **Computed behavior**

* checks route-key → id mapping first
* falls back to `find(routeValue, opts)` when needed

### **Example**

```js
const doc = await Doc.findByRouteKey("intro-to-rawnode", {
  ttlMs: 60_000
});
```

---

## **6.4 `list(params = {}, opts = {})`**

### **`params` shape**

Any object accepted by `toQueryString(...)`.

### **Confirmed query-string rules**

* `null` / `undefined` values are skipped
* arrays become repeated keys
* everything else is stringified

### **Examples**

```js
await Doc.list({ page: 2, limit: 20 });
```

```js
await Doc.list({ tag: ["js", "reactive"] });
// -> ?tag=js&tag=reactive
```

### **`opts` table**

| Option    | Type                       |     Default | Meaning                           |
| --------- | -------------------------- | ----------: | --------------------------------- |
| `signal`  | `AbortSignal \| undefined` | `undefined` | Request cancellation              |
| `headers` | `object \| undefined`      | `undefined` | Extra request headers             |
| `ttlMs`   | `number \| undefined`      | `undefined` | TTL metadata for upserted records |

---

## **6.5 `request(method, url, opts = {})`**

| Option        | Type                       |         Default | Meaning                | Notes                                        |
| ------------- | -------------------------- | --------------: | ---------------------- | -------------------------------------------- |
| `body`        | `any`                      |     `undefined` | Request body           | JSON-stringified unless string or `FormData` |
| `headers`     | `object`                   |            `{}` | Request headers        | Cloned into a fresh local object             |
| `credentials` | `string`                   | `'same-origin'` | Fetch credentials mode | Used only in built-in fetch path             |
| `signal`      | `AbortSignal \| undefined` |     `undefined` | Request cancellation   | Passed to fetch                              |

### **Computed rules**

* non-`FormData` body → `Content-Type: application/json` unless already set
* non-string non-`FormData` body → `JSON.stringify(body)`
* JSON response content type → `res.json()`
* other content types → `res.text()`
* non-OK response → `HttpError`

### **Example**

```js
const payload = await Doc.request("POST", "/api/docs", {
  body: { title: "Hello" },
  headers: { "Accept": "application/json" }
});
```

---

## **6.6 `commit({ ttlMs } = {})`**

| Option  | Type                  |     Default | Meaning                                |
| ------- | --------------------- | ----------: | -------------------------------------- |
| `ttlMs` | `number \| undefined` | `undefined` | Per-call TTL metadata for cache upsert |

### **Computed behavior**

* if `id()` is `null`/`undefined`, the method returns early and does not write to cache
* otherwise it writes `toJSON()` into cache and resets `_original`

### **Example**

```js
doc.commit({ ttlMs: 5_000 });
```

---

## **6.7 `refresh(opts = {})`**

`refresh()` forwards to:

```js
this.constructor.findByRouteKey(this.getRouteKey(), { force: true, ...opts })
```

That means its default force behavior is **computed**, not hardcoded in a table.

| Option    | Type                       |            Default | Meaning                        | Notes                                                                         |
| --------- | -------------------------- | -----------------: | ------------------------------ | ----------------------------------------------------------------------------- |
| `force`   | `boolean`                  | effectively `true` | Force fresh lookup             | Passing `force: false` overrides the built-in default because of spread order |
| `signal`  | `AbortSignal \| undefined` |        `undefined` | Request cancellation           | Passed through                                                                |
| `headers` | `object \| undefined`      |        `undefined` | Extra request headers          | Passed through                                                                |
| `ttlMs`   | `number \| undefined`      |        `undefined` | TTL for resulting cache writes | Passed through                                                                |

### **Example**

```js
await doc.refresh();
await doc.refresh({ force: false });
```

> **Important**
> The second call is valid. Because the method builds `{ force: true, ...opts }`, the caller can still override force back to `false`.

---

## **6.8 `save(opts = {})`**

| Option    | Type                       |     Default | Meaning               | Notes                                                   |
| --------- | -------------------------- | ----------: | --------------------- | ------------------------------------------------------- |
| `method`  | `string \| undefined`      |    computed | HTTP method override  | Existing → `PUT`, new → `POST`                          |
| `url`     | `string \| undefined`      |    computed | URL override          | Existing → `showUrl(getRouteKey())`, new → `indexUrl()` |
| `headers` | `object \| undefined`      | `undefined` | Extra request headers | Passed to `request()`                                   |
| `signal`  | `AbortSignal \| undefined` | `undefined` | Request cancellation  | Passed to `request()`                                   |

### **Exact computed defaults**

```js
const method = this.exists ? (opts.method || 'PUT') : (opts.method || 'POST');
const url = this.exists ? (opts.url || C.showUrl(key)) : (opts.url || C.indexUrl());
```

### **Example — default create**

```js
const doc = new Doc({ title: "New" });
await doc.save(); // POST /api/docs
```

### **Example — default update**

```js
const doc = new Doc({ id: 1, title: "Updated" }, { exists: true });
await doc.save(); // PUT /api/docs/1
```

### **Example — PATCH override**

```js
await doc.save({
  method: "PATCH",
  url: "/api/docs/1/publish"
});
```

---

## **6.9 `delete(opts = {})`**

| Option    | Type                       |                              Default | Meaning                  |
| --------- | -------------------------- | -----------------------------------: | ------------------------ |
| `url`     | `string \| undefined`      | `constructor.showUrl(getRouteKey())` | Delete endpoint override |
| `headers` | `object \| undefined`      |                          `undefined` | Extra request headers    |
| `signal`  | `AbortSignal \| undefined` |                          `undefined` | Request cancellation     |

### **Example**

```js
await doc.delete();
```

```js
await doc.delete({
  url: "/api/docs/1/archive-delete"
});
```

---

## **6.10 `bindParam(paramName, opts = {})`**

| Option       | Type                              |     Default | Meaning                                         | Notes                                              |
| ------------ | --------------------------------- | ----------: | ----------------------------------------------- | -------------------------------------------------- |
| `routeParam` | `string \| undefined`             |    computed | Route field name                                | First priority                                     |
| `alias`      | `string \| undefined`             | `undefined` | Alternative way to specify the route field name | Used only when `routeParam` is absent              |
| `field`      | `string \| undefined`             | `undefined` | Another alternative for the route field name    | Used only when `routeParam` and `alias` are absent |
| `where`      | `RegExp \| function \| undefined` | `undefined` | Route param constraint                          | Passed to `Store.param()`                          |
| `ttlMs`      | `number \| undefined`             | `undefined` | TTL for route-key model loads                   | Passed into `findByRouteKey()` and Store config    |

### **Exact computed route field**

```js
const routeParam = String(
  opts.routeParam || opts.alias || opts.field || this.rk()
).trim();
```

### **Important nuance**

`bindParam()` does **not** expose the full multi-alias flexibility of `Store.param(...)`. It computes a single route field string, then passes:

```js
alias: [routeParam]
```

So `alias` here is really an alternative spelling for **one** route parameter name, not a full alias array API.

### **Example**

```js
Doc.bindParam("doc", {
  routeParam: "slug",
  where: /^[a-z0-9-]+$/i,
  ttlMs: 60_000
});
```

> **Important**
> `bindParam()` intentionally passes `cache: 'none'` into `Store.param(...)` so Store-level caching does not persist live model instances. Model caching stays raw-data-only.

---

# **7. Computed Defaults Cheat Sheet**

This is the “how the file thinks” section.

## **7.1 Naming and keys**

```js
modelName = type ?? className ?? "Model"
pk = primaryKey ?? "id"
rk = routeKeyName ?? pk
```

## **7.2 Store and cache resolution**

```js
store = static store ?? defaultStore
cache = static cache ?? store.models ?? store.cache
```

## **7.3 URL resolution**

```js
indexUrl = endpoint.trimTrailingSlashes()
showUrl = joinUrl(indexUrl, encodeURIComponent(key))
```

## **7.4 Instance existence**

```js
exists = !!opts.exists || attrs[pk] != null
```

## **7.5 Save behavior**

```js
method = exists ? "PUT" : "POST"
url = exists ? showUrl(getRouteKey()) : indexUrl()
```

## **7.6 Refresh behavior**

```js
findByRouteKey(getRouteKey(), { force: true, ...opts })
```

## **7.7 TTL precedence**

```js
perCallTtl ?? static cacheTtlMs
```

## **7.8 Bind-param route field**

```js
opts.routeParam || opts.alias || opts.field || rk()
```

This cheat sheet is the fastest way to predict runtime behavior without rereading the whole file.

---

# **8. Recommended Configuration Presets**

This section translates the raw option surface into sensible real-world patterns.

---

## **8.1 Preset A — Minimal numeric-ID CRUD model**

Best for ordinary same-origin JSON resources.

```js
import { Model } from "./Model.js";

class Post extends Model {
  static endpoint = "/api/posts";
}
```

### **Behavior**

* primary key is `id`
* route key is also `id`
* proxy-backed instance access is enabled
* default store and default cache are used
* built-in `fetch()` path is used

### **Use this for**

* admin resources
* dashboards
* internal CRUD panels
* standard JSON APIs

---

## **8.2 Preset B — Slug-routed content model**

Best for CMS-like routes and public document pages.

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
  static cacheTtlMs = 60_000;
}
```

### **Behavior**

* canonical internal identity remains `id`
* routes serialize and resolve via `slug`
* cache entries get a 60-second model-level TTL hint

### **Pair with**

```js
Doc.bindParam("doc", {
  routeParam: "slug",
  where: /^[a-z0-9-]+$/i
});
```

### **Use this for**

* articles
* docs
* product pages
* any record with a stable public slug

---

## **8.3 Preset C — Explicit non-proxy model**

Best for strict codebases and tests.

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static useProxy = false;
}
```

### **Behavior**

* no Proxy wrapper
* attributes are accessed explicitly with `get()` / `set()`

### **Use this for**

* highly explicit code conventions
* debugging-heavy teams
* scenarios where returned `this` values should be ordinary instance values

---

## **8.4 Preset D — Read-heavy model with no live subscriptions**

Best when identity reuse is useful, but automatic cache-driven hydration is not.

```js
import { Model } from "./Model.js";

class Report extends Model {
  static endpoint = "/api/reports";
}

Report.identity({
  enabled: true,
  subscribe: false,
  preserveDirty: true
});
```

### **Behavior**

* one live instance per PK
* repeated materialization reuses the instance
* cache changes do not auto-update that instance

### **Use this for**

* report viewers
* snapshots
* background-loaded records where live cache hydration would be noise

---

## **8.5 Preset E — Stateless batch/transform model**

Best for one-shot processing pipelines.

```js
import { Model } from "./Model.js";

class AuditLog extends Model {
  static endpoint = "/api/audit-logs";
  static useProxy = false;
}

AuditLog.identity(false);
```

### **Behavior**

* no identity reuse
* no identity subscriptions
* no proxy wrapper
* each materialization is a fresh instance

### **Use this for**

* log processing
* export tools
* background sync flows
* tests that want fully isolated instances

---

## **8.6 Preset F — Shared base model with common transport**

Best for larger apps with many resources.

```js
import { Model, HttpError } from "./Model.js";

class ApiModel extends Model {
  static cachePrefix = "app";
  static cacheTtlMs = 60_000;

  static fetcher = async (method, url, opts = {}) => {
    const headers = {
      "Accept": "application/json",
      ...(opts.headers || {})
    };

    let body = opts.body;
    if (body != null && !(body instanceof FormData)) {
      headers["Content-Type"] = headers["Content-Type"] || "application/json";
      body = typeof body === "string" ? body : JSON.stringify(body);
    }

    const res = await fetch(url, {
      method,
      headers,
      body,
      credentials: opts.credentials || "same-origin",
      signal: opts.signal
    });

    const payload = await res.json().catch(() => null);

    if (!res.ok) {
      throw new HttpError(res.status, payload?.message || res.statusText, payload);
    }

    return payload;
  };
}

ApiModel.identity({
  enabled: true,
  subscribe: true,
  preserveDirty: true
});

class Doc extends ApiModel {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

class User extends ApiModel {
  static endpoint = "/api/users";
}
```

### **Why this pattern is strong**

It centralizes:

* transport policy
* cache policy
* identity defaults

while allowing each resource to define only:

* endpoint
* route identity
* resource-specific choices

---

# **9. Store and Cache Integration Guidance**

This section turns the abstract contracts into practical setup advice.

---

## **9.1 What `Model.js` expects from the Store**

### **Minimum for ordinary model loading**

A store that exposes either:

* `models`
* or `cache`

### **Required for `bindParam()`**

A store that also exposes:

* `param(name, loader, opts)`

Without it, `bindParam()` throws.

### **Practical implication**

`bindParam()` is optional. CRUD usage does not require Store param binding.

---

## **9.2 What `Model.js` expects from the Cache**

Feature-by-feature:

| Model Feature           | Cache Requirement |
| ----------------------- | ----------------- |
| `peek()`                | `get()`           |
| `upsert()`              | `set()`           |
| route-key mapping       | `set()` + `get()` |
| `delete()` cleanup      | `del()`           |
| `select()`              | `select()`        |
| identity live hydration | `subscribe()`     |

### **Practical implication**

A very minimal cache can support only some model features.

For example:

* no `select()` means `Model.select()` will not work
* no `subscribe()` means identity `subscribe: true` cannot auto-hydrate live instances
* no `del()` means delete cleanup will fail

---

## **9.3 Default store behavior in the provided `Store.js`**

The provided `Store.js` is a strong fit for `Model.js` because it already has:

* a dedicated `models` cache
* Store param registration
* parameter serialization helpers
* persistence and broadcast support for raw model data

This is why `Model.js` can stay small. It delegates persistence and broader cache policy outward.

> **Security Note**
> In the provided store, model data may be persisted and broadcast by the underlying cache layer. That is excellent for sync and performance, but it also means sensitive data should not be stored casually inside model attributes unless that persistence model is acceptable for your app.

---

# **10. Configuration Mistakes and How to Avoid Them**

This section focuses on configuration errors, not general runtime bugs.

---

## **10.1 Missing `endpoint`**

### **Symptom**

Calls like `find()`, `list()`, or `save()` throw before requesting anything.

### **Cause**

`indexUrl()` requires a non-empty `static endpoint`.

### **Fix**

Define the collection endpoint:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}
```

---

## **10.2 Wrong `routeKeyName`**

### **Symptom**

`save()`, `refresh()`, or `delete()` hit the wrong item URL.

### **Cause**

These methods use `getRouteKey()` for existing records.

### **Fix**

Set `routeKeyName` only when the server actually accepts that field in the item URL.

Good:

```js
static routeKeyName = "slug";
```

only when `/api/docs/<slug>` is valid.

---

## **10.3 Using nested top-level objects with dirty tracking**

### **Symptom**

Models appear dirty immediately or too often.

### **Cause**

Dirty tracking is shallow and strict.

### **Fix**

Prefer flat, JSON-like top-level fields:

Good:

```js
{ title: "A", slug: "a", published: true }
```

Risky:

```js
{ settings: { dark: true }, tags: ["a", "b"] }
```

---

## **10.4 Proxy mode surprises**

### **Symptom**

Chained method returns do not behave like proxied objects.

### **Cause**

Methods are bound to the underlying instance, and `this` returns that raw target.

### **Fix**

Either:

* keep using the original proxied variable
* or set `static useProxy = false`

---

## **10.5 Custom fetcher with inconsistent response shape**

### **Symptom**

`save()` or `refresh()` crashes on `toJSON()` access.

### **Cause**

The custom fetcher or server returns a payload that is not a single-record object for those flows.

### **Fix**

Ensure create/update/show flows return a single record or envelope resolving to one.

Good:

```js
{ data: { id: 1, title: "Saved" } }
```

Risky:

```js
[{ id: 1, title: "Saved" }]
```

---

## **10.6 `bindParam()` without Store support**

### **Symptom**

`bindParam()` throws.

### **Cause**

The configured store has no `param(...)` method.

### **Fix**

Use the provided `Store.js` or a compatible store implementation.

---

## **10.7 Stale route-key mapping after delete**

### **Symptom**

A route key may still map to a deleted ID in cache until overwritten or expired.

### **Cause**

`delete()` removes the primary raw record entry, but does not remove the route-index entry.

### **Fix**

Use reasonable TTL settings, refresh flows, or broader cache invalidation where route-key churn matters.

---

# **11. Performance and Safety Implications of Configuration**

Configuration choices directly affect runtime cost and operational safety.

---

## **11.1 Identity subscriptions are powerful, but not free**

`subscribe: true` gives live instance coherence, but each identity-mapped record may also attach an active cache subscription.

### **Choose this when**

* UI coherence matters
* shared live records are central
* cache-driven updates should hydrate open objects

### **Reduce it when**

* many records are opened briefly
* you do not need auto-hydration
* memory/subscription fan-out matters

---

## **11.2 Proxy mode optimizes ergonomics, not simplicity**

Proxy mode is great DX, but it adds mental overhead around:

* method returns
* enumeration
* attribute/property collisions

### **Choose `useProxy = true` when**

* ergonomic attribute access matters most

### **Choose `useProxy = false` when**

* explicitness matters most

---

## **11.3 `routeKeyName` should be stable**

Using a mutable slug as the routing key is fine, but recognize the consequences:

* save/delete/refresh URLs depend on it
* cached route-index entries depend on it
* route-based lookups depend on it

Stable route keys reduce surprises.

---

## **11.4 Custom fetchers should preserve safety properties**

The built-in request path already gives you:

* path-segment encoding
* JSON body handling
* structured error conversion

A custom fetcher should preserve that same discipline unless you intentionally want different behavior.

---

## **11.5 Persistent model caches need data discipline**

With the provided store, model data can be persisted and broadcast.

That is excellent for performance and sync, but it means:

* secrets do not belong in ordinary model attributes unless that persistence is acceptable
* short-lived or ultra-sensitive data may deserve a dedicated non-persistent cache override

---

# **12. Summary**

`Model.js` has a compact configuration surface, but it is carefully designed.

The most important configuration decisions are:

### **1. Define the right identity**

* `primaryKey` for canonical record identity
* `routeKeyName` for public routing identity

### **2. Define the right transport**

* built-in `fetch()` for straightforward same-origin JSON
* custom `fetcher` for advanced request policy

### **3. Define the right storage**

* default store/cache for persistent app models
* direct `cache` overrides for special cases

### **4. Choose the right ergonomics**

* `useProxy = true` for friendly property access
* `useProxy = false` for stricter explicitness

### **5. Choose the right identity behavior**

* `enabled`, `subscribe`, and `preserveDirty` together determine how alive your live objects really are

### **6. Respect the module’s intended payload shape**

The whole design works best when model attributes stay JSON-like and reasonably flat.

Chapter 6 will move into **real-world recipes and usage patterns**, starting with model subclassing patterns, slug-routed records, optimistic local edits, route binding, and clean error handling.

---

Reply: **“Begin Chapter 6”** to continue.

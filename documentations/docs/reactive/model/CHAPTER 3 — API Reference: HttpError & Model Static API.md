# **RawNode Reactive — `core/Model.js` Documentation**

## **CHAPTER 3 — API Reference: `HttpError` & `Model` Static API**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter is the first full reference chapter.

Its job is to document, in precise API form, the **exported error class** and the **static side of `Model`**:

* class-level configuration
* cache and store resolution
* raw-to-instance materialization
* cache writes and reads
* fetching and query helpers
* URL and HTTP behavior
* identity-map controls
* model lifecycle events
* route parameter binding

This chapter does **not** cover instance methods such as `.save()`, `.delete()`, `.commit()`, or `.rollback()` in detail. Those are handled in the next chapter.

> **Note**
> Underscore-prefixed methods such as `_identityState()` or `_identityAttach()` are real methods in the source, but they are internal-by-convention. They are referenced when needed to explain behavior, but they are **not** treated here as the primary public API.

---

# **2. Static API Surface Overview**

Below is the confirmed public surface covered in this chapter.

## **2.1 Export Table**

| Export       | Type  | Purpose                                                                                         | Stable?     |
| ------------ | ----- | ----------------------------------------------------------------------------------------------- | ----------- |
| `HttpError`  | Class | Structured HTTP error carrying `status` and `payload`                                           | ✅ Confirmed |
| `Model`      | Class | Base class for endpoint-backed records, cache integration, identity mapping, and CRUD lifecycle | ✅ Confirmed |
| `ModelQuery` | Class | Fluent params wrapper over `Model.list()`                                                       | ✅ Confirmed |

---

## **2.2 `Model` Static API Table**

| API                                | Type            | Purpose                                                   | Stable?     |
| ---------------------------------- | --------------- | --------------------------------------------------------- | ----------- |
| `type`                             | static property | Override model display/cache name                         | ✅ Public    |
| `endpoint`                         | static property | Base collection URL                                       | ✅ Public    |
| `primaryKey`                       | static property | Primary identifier field                                  | ✅ Public    |
| `routeKeyName`                     | static property | Route identifier field                                    | ✅ Public    |
| `cachePrefix`                      | static property | Cache namespace prefix                                    | ✅ Public    |
| `cacheTtlMs`                       | static property | Default cache TTL override                                | ✅ Public    |
| `useProxy`                         | static property | Enables proxy-backed instance attrs                       | ✅ Public    |
| `store`                            | static property | Store provider                                            | ✅ Public    |
| `cache`                            | static property | Explicit cache override                                   | ✅ Public    |
| `fetcher`                          | static property | Custom request handler                                    | ✅ Public    |
| `modelName()`                      | static method   | Resolve model name                                        | ✅ Public    |
| `pk()`                             | static method   | Resolve primary key name                                  | ✅ Public    |
| `rk()`                             | static method   | Resolve route key name                                    | ✅ Public    |
| `getStore()`                       | static method   | Resolve active store                                      | ✅ Public    |
| `getCache()`                       | static method   | Resolve active cache                                      | ✅ Public    |
| `make(attrs)`                      | static method   | Create a new model instance                               | ✅ Public    |
| `from(raw, opts)`                  | static method   | Materialize raw data into a model instance                | ✅ Public    |
| `cacheKey(id)`                     | static method   | Build raw-record cache key                                | ⚠️ Advanced |
| `routeIndexKey(routeValue)`        | static method   | Build route-key index cache key                           | ⚠️ Advanced |
| `upsert(raw, opts)`                | static method   | Write raw payload into cache and return model instance(s) | ✅ Public    |
| `peek(id)`                         | static method   | Synchronously read from cache                             | ✅ Public    |
| `select(id)`                       | static method   | Return a reactive selector for a cached model             | ✅ Public    |
| `find(id, opts)`                   | static method   | Cache-first single-record loader                          | ✅ Public    |
| `findByRouteKey(routeValue, opts)` | static method   | Route-key-aware single-record loader                      | ✅ Public    |
| `list(params, opts)`               | static method   | Collection loader                                         | ✅ Public    |
| `query(params)`                    | static method   | Create a fluent `ModelQuery`                              | ✅ Public    |
| `indexUrl()`                       | static method   | Resolve normalized collection URL                         | ✅ Public    |
| `showUrl(key)`                     | static method   | Resolve normalized item URL                               | ✅ Public    |
| `request(method, url, opts)`       | static method   | Low-level transport helper                                | ⚠️ Advanced |
| `identity(onOrOpts)`               | static method   | Configure identity-map behavior                           | ✅ Public    |
| `identityEnabled()`                | static method   | Check whether identity mapping is enabled                 | ✅ Public    |
| `getIdentity(id)`                  | static method   | Read live instance from identity map                      | ✅ Public    |
| `forgetIdentity(id)`               | static method   | Remove one identity-map entry                             | ✅ Public    |
| `clearIdentityMap()`               | static method   | Remove all identity-map entries                           | ✅ Public    |
| `on(event, fn)`                    | static method   | Register lifecycle listener                               | ✅ Public    |
| `off(event, fn)`                   | static method   | Remove lifecycle listener                                 | ✅ Public    |
| `emit(event, ...args)`             | static method   | Run lifecycle listeners                                   | ⚠️ Advanced |
| `bindParam(paramName, opts)`       | static method   | Register Store param binding for route resolution         | ✅ Public    |

---

# **3. `HttpError` Reference**

`HttpError` is the error type used by `Model.request()` when a response is not OK.

## **3.1 Signature**

```js
export class HttpError extends Error {
  constructor(status, message, payload)
}
```

---

## **3.2 Constructor Parameters**

| Parameter | Type     |          Default | Required | Meaning                                 | Notes                                                 |
| --------- | -------- | ---------------: | -------- | --------------------------------------- | ----------------------------------------------------- |
| `status`  | `any`    |                — | Yes      | HTTP-like status value                  | In `request()`, this is the numeric `Response.status` |
| `message` | `string` | `HTTP ${status}` | No       | Human-readable message                  | Uses fallback string when falsy                       |
| `payload` | `any`    |                — | No       | Parsed response body or related context | Often object, text, or `null`                         |

---

## **3.3 Runtime Behavior**

When you construct `HttpError`:

* `super(message || \`HTTP ${status}`)` is called
* `name` is set to `"HttpError"`
* `status` is assigned directly
* `payload` is assigned directly

## **3.4 Return Value**

Constructor returns a standard `Error` subclass instance.

## **3.5 Side Effects**

None beyond object construction.

## **3.6 Throws**

The constructor itself does not intentionally throw.

## **3.7 Runtime Environment**

Environment-agnostic. It does not use browser-only APIs.

---

## **3.8 Example — Catching failed model loads**

```js
import { Model, HttpError } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
}

try {
  await Doc.find(999999, { force: true });
} catch (err) {
  if (err instanceof HttpError) {
    console.error("Status:", err.status);
    console.error("Payload:", err.payload);
  } else {
    throw err;
  }
}
```

---

## **3.9 Example — Throwing `HttpError` from a custom fetcher**

```js
import { Model, HttpError } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";

  static fetcher = async (method, url, opts = {}) => {
    const res = await fetch(url, {
      method,
      headers: {
        "Accept": "application/json",
        ...(opts.headers || {})
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });

    const payload = await res.json().catch(() => null);

    if (!res.ok) {
      throw new HttpError(res.status, payload?.message || res.statusText, payload);
    }

    return payload;
  };
}
```

> **Important**
> When you provide a custom `fetcher`, `Model.request()` returns whatever the fetcher returns. That means **your fetcher becomes responsible** for parsing, validation, and error behavior.

---

# **4. `Model` Class-Level Configuration**

A subclass customizes `Model` primarily through static properties.

## **4.1 Configuration Table**

| Property       | Type               |                 Default | Meaning                                            | Notes                                                         |
| -------------- | ------------------ | ----------------------: | -------------------------------------------------- | ------------------------------------------------------------- |
| `type`         | `string \| null`   |                  `null` | Explicit model name override                       | Falls back to class name via `modelName()`                    |
| `endpoint`     | `string`           |                    `''` | Base collection URL                                | Required for `indexUrl()`, `find()`, `list()`, `save()`, etc. |
| `primaryKey`   | `string`           |                  `'id'` | Field treated as canonical record ID               | Used by cache identity and instance `id()`                    |
| `routeKeyName` | `string \| null`   |                  `null` | Field used for routing                             | Falls back to `primaryKey` via `rk()`                         |
| `cachePrefix`  | `string`           |               `'model'` | Prefix for cache keys                              | Namespaces record and route-index entries                     |
| `cacheTtlMs`   | `number \| null`   |                  `null` | Default TTL metadata for cache writes              | Used by `upsert()` unless per-call `ttlMs` overrides it       |
| `useProxy`     | `boolean`          |                  `true` | Enables proxy-based attribute access for instances | Affects constructor behavior; instance chapter covers details |
| `store`        | `object`           | imported `defaultStore` | Store provider                                     | Used by `getStore()` and `bindParam()`                        |
| `cache`        | `object \| null`   |                  `null` | Explicit cache override                            | Takes precedence over `store.models` / `store.cache`          |
| `fetcher`      | `function \| null` |                  `null` | Custom transport function                          | If present, bypasses built-in `fetch()` handling              |

---

## **4.2 Minimal Subclass**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
}
```

This is the smallest useful subclass.

---

## **4.3 A More Explicit Subclass**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static type = "Document";
  static endpoint = "/api/docs";
  static primaryKey = "id";
  static routeKeyName = "slug";
  static cachePrefix = "model";
  static cacheTtlMs = 60_000;
}
```

This version makes the naming, route identity, and TTL behavior explicit.

---

## **4.4 Practical Guidance**

### **Use `type` when:**

* your class name is minified
* your class name is too generic
* you want cache keys to use a stable explicit name

### **Use `routeKeyName` when:**

* the router should prefer `slug`, `uuid`, or another public identifier
* reverse routing should not use the primary key

### **Use `cache` when:**

* a model needs a dedicated cache implementation
* you want to isolate one model from the default store cache

### **Use `fetcher` when:**

* you need custom auth behavior
* you need a non-browser request layer
* you want full control over response parsing or errors

> **Warning**
> `endpoint` defaults to an empty string. Any API that ultimately calls `indexUrl()` will throw until you define it.

---

# **5. Identity, Naming, and Storage Helper APIs**

These static helpers keep the rest of the class consistent.

---

## **5.1 `Model.modelName()`**

### **Signature**

```js
static modelName()
```

### **Parameters**

None.

### **Returns**

`string`

### **Resolution Order**

1. `this.type`
2. `this.name`
3. `"Model"`

### **Side Effects**

None.

### **Throws**

No intentional throws.

### **Runtime Environment**

Environment-agnostic.

### **Examples**

```js
class Doc extends Model {}
console.log(Doc.modelName()); // "Doc"
```

```js
class Doc extends Model {
  static type = "Document";
}
console.log(Doc.modelName()); // "Document"
```

---

## **5.2 `Model.pk()`**

### **Signature**

```js
static pk()
```

### **Returns**

`string`

### **Behavior**

Returns `this.primaryKey || 'id'`.

### **Examples**

```js
class Doc extends Model {}
console.log(Doc.pk()); // "id"
```

```js
class Doc extends Model {
  static primaryKey = "uuid";
}
console.log(Doc.pk()); // "uuid"
```

---

## **5.3 `Model.rk()`**

### **Signature**

```js
static rk()
```

### **Returns**

`string`

### **Behavior**

Returns `this.routeKeyName || this.pk()`.

### **Examples**

```js
class Doc extends Model {}
console.log(Doc.rk()); // "id"
```

```js
class Doc extends Model {
  static primaryKey = "id";
  static routeKeyName = "slug";
}
console.log(Doc.rk()); // "slug"
```

---

## **5.4 `Model.getStore()`**

### **Signature**

```js
static getStore()
```

### **Returns**

Store-like object.

### **Behavior**

Returns `this.store || defaultStore`.

### **Side Effects**

None.

### **Throws**

No intentional throws.

### **Runtime Environment**

Depends on the configured store implementation, not on `Model` itself.

### **Examples**

```js
class Doc extends Model {}
const store = Doc.getStore();
console.log(typeof store); // "object"
```

```js
const customStore = {
  models: new Map()
};

class Doc extends Model {
  static store = customStore;
}

console.log(Doc.getStore() === customStore); // true
```

---

## **5.5 `Model.getCache()`**

### **Signature**

```js
static getCache()
```

### **Returns**

Cache-like object.

### **Resolution Order**

1. `this.cache`
2. `this.getStore().models`
3. `this.getStore().cache`

### **Required Cache Shape**

For the full API surface, the cache should support some or all of:

* `get(key)`
* `set(key, value, meta?)`
* `del(key)`
* `has(key)`
* `select(key)`
* `subscribe(pattern, fn)`

Not every method needs every function, but some APIs do.

### **Examples**

```js
class Doc extends Model {}
const cache = Doc.getCache();
console.log(typeof cache.get === "function"); // expected true in normal setup
```

```js
const memoryCache = {
  map: new Map(),
  get(key) { return this.map.get(key); },
  set(key, value) { this.map.set(key, value); },
  del(key) { this.map.delete(key); },
  has(key) { return this.map.has(key); },
  select(key) { return () => this.map.get(key); }
};

class Doc extends Model {
  static cache = memoryCache;
}

console.log(Doc.getCache() === memoryCache); // true
```

---

# **6. Static Construction APIs**

These APIs create model instances from scratch or from raw data.

---

## **6.1 `Model.make(attrs = {})`**

### **Signature**

```js
static make(attrs = {})
```

### **Parameters**

| Parameter | Type     | Default | Required | Meaning                             |
| --------- | -------- | ------: | -------- | ----------------------------------- |
| `attrs`   | `object` |    `{}` | No       | Initial attributes for the instance |

### **Returns**

A new instance of the current subclass.

### **Side Effects**

No cache writes. No network calls.

### **Throws**

No intentional throws from `make()` itself.

### **Runtime Environment**

Environment-agnostic.

### **Behavior**

Creates:

```js
new this(attrs, { exists: false })
```

### **Important Nuance**

Because the constructor sets:

```js
this.exists = !!opts.exists || (this._attrs[this.constructor.pk()] != null)
```

a `make()` call with an attribute object that **already contains the primary key** will still produce `exists === true`.

That means `make()` is best understood as:

> “Create a fresh instance without automatically writing to cache,”
> not
> “Force `exists` to remain false under all circumstances.”

### **Example — Normal unsaved draft**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = Doc.make({
  title: "Draft",
  slug: "draft"
});

console.log(doc.exists); // false
```

### **Example — Primary key present**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = Doc.make({
  id: 42,
  title: "Seeded record"
});

console.log(doc.exists); // true
```

> **Warning**
> If you want a truly unsaved instance, do not include the primary key field in `attrs`.

---

## **6.2 `Model.from(raw, opts = {})`**

### **Signature**

```js
static from(raw, opts = {})
```

### **Parameters**

| Parameter       | Type                     |     Default | Required | Meaning                                      | Notes                                                |
| --------------- | ------------------------ | ----------: | -------- | -------------------------------------------- | ---------------------------------------------------- |
| `raw`           | `object \| Model \| any` |           — | Yes      | Raw payload or existing model instance       | Falsy values return `null`                           |
| `opts.exists`   | `boolean \| undefined`   | `undefined` | No       | Explicit existence hint                      | Passed into constructor or identity hydration        |
| `opts.identity` | `boolean \| undefined`   | `undefined` | No       | Per-call identity override                   | `false` disables identity reuse for this call        |
| `opts.meta`     | `object \| undefined`    | `undefined` | No       | Meta object merged during identity hydration | Used only when reusing an existing identity instance |

### **Returns**

* model instance
* or `null`

### **Side Effects**

May:

* create a new model instance
* reuse and hydrate an existing identity-map instance
* attach a cache subscription for identity hydration
* emit the `hydrated` event

### **Throws**

No intentional throws for falsy or invalid inputs. Invalid or non-object payloads usually return `null`.

### **Runtime Environment**

Environment-agnostic, but identity subscription requires a cache with `subscribe()` if enabled.

---

### **Behavior Summary**

`from()` does the following:

1. return `null` for falsy input
2. return `raw` directly if it is already an instance of the current subclass
3. normalize envelopes using `_ingestPayload()`
4. decide whether identity mapping is active
5. if identity is active and the payload has a primary key:

   * reuse the existing live instance if present
   * otherwise create and register a new one
6. if identity is disabled or no primary key exists:

   * create a fresh instance

### **Example — Identity reuse**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const a = Doc.from({ id: 1, title: "Intro" });
const b = Doc.from({ id: 1, title: "Intro" });

console.log(a === b); // true by default
```

### **Example — Force a fresh instance**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const a = Doc.from({ id: 1, title: "Intro" });
const b = Doc.from({ id: 1, title: "Intro" }, { identity: false });

console.log(a === b); // false
```

> **Tip**
> `from()` is the safest general-purpose entry point when you already have raw payloads in memory and want a model instance without deciding manually whether to use identity caching.

---

# **7. Static Cache APIs**

These methods manage raw record storage and cache-derived reads.

---

## **7.1 `Model.cacheKey(id)`**

### **Signature**

```js
static cacheKey(id)
```

### **Parameters**

| Parameter | Type  | Default | Required | Meaning                                 |
| --------- | ----- | ------: | -------- | --------------------------------------- |
| `id`      | `any` |       — | Yes      | Primary-key value or similar identifier |

### **Returns**

`string`

### **Behavior**

Builds:

```js
`${this.cachePrefix}:${this.modelName()}:${String(id)}`
```

### **Side Effects**

None.

### **Throws**

No intentional throws.

### **Runtime Environment**

Environment-agnostic.

### **Examples**

```js
class Doc extends Model {}
console.log(Doc.cacheKey(7)); // "model:Doc:7"
```

```js
class Doc extends Model {
  static type = "Document";
  static cachePrefix = "entity";
}
console.log(Doc.cacheKey("abc")); // "entity:Document:abc"
```

---

## **7.2 `Model.routeIndexKey(routeValue)`**

### **Signature**

```js
static routeIndexKey(routeValue)
```

### **Returns**

`string`

### **Behavior**

Builds:

```js
`${this.cachePrefix}:${this.modelName()}:route:${String(routeValue)}`
```

### **Purpose**

Maps a route key such as a slug to the primary key of the record.

### **Examples**

```js
class Doc extends Model {}
console.log(Doc.routeIndexKey("intro-to-rawnode"));
// "model:Doc:route:intro-to-rawnode"
```

```js
class Doc extends Model {
  static type = "Document";
}
console.log(Doc.routeIndexKey(55));
// "model:Document:route:55"
```

---

## **7.3 `Model.upsert(raw, { ttlMs } = {})`**

### **Signature**

```js
static upsert(raw, { ttlMs } = {})
```

### **Parameters**

| Parameter | Type                  |     Default | Required | Meaning                        | Notes                                |
| --------- | --------------------- | ----------: | -------- | ------------------------------ | ------------------------------------ |
| `raw`     | `object \| object[]`  |           — | Yes      | Raw record or array of records | Envelope-aware                       |
| `ttlMs`   | `number \| undefined` | `undefined` | No       | Per-call TTL metadata          | Overrides `cacheTtlMs` when provided |

### **Returns**

* model instance
* array of model instances
* or `null`

### **Side Effects**

* writes raw objects into cache
* writes route-key → id mapping when available
* may create or reuse live instances through `from()`

### **Throws**

Depends on cache implementation. `Model` itself does not intentionally throw here.

### **Runtime Environment**

Depends on the cache implementation returned by `getCache()`.

---

### **Behavior Details**

* Arrays are processed item by item
* Payloads are normalized through `_ingestPayload()`
* If the resulting object has no primary key, `upsert()` returns `null`
* Cache metadata includes TTL only when:

  * `ttlMs` is passed, or
  * `this.cacheTtlMs` is not `null`

### **Example — Single object**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const doc = Doc.upsert({
  id: 1,
  slug: "intro",
  title: "Intro"
});

console.log(doc.title); // "Intro"
```

### **Example — Array payload**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const docs = Doc.upsert([
  { id: 1, slug: "a", title: "A" },
  { id: 2, slug: "b", title: "B" }
]);

console.log(docs.length); // 2
```

### **Example — Route index effect**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

Doc.upsert({ id: 1, slug: "intro", title: "Intro" });

const hit = await Doc.findByRouteKey("intro");
console.log(hit.id()); // 1
```

> **Note**
> `upsert()` caches **raw JSON-like data**, not the model instance itself.

---

## **7.4 `Model.peek(id)`**

### **Signature**

```js
static peek(id)
```

### **Parameters**

| Parameter | Type  | Default | Required | Meaning                        |
| --------- | ----- | ------: | -------- | ------------------------------ |
| `id`      | `any` |       — | Yes      | Primary key to read from cache |

### **Returns**

* model instance
* or `null`

### **Side Effects**

None beyond instance materialization if raw data exists.

### **Throws**

Depends on cache implementation.

### **Runtime Environment**

Depends on cache implementation.

### **Example — Synchronous cache hit**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

Doc.upsert({ id: 1, title: "Intro" });

const doc = Doc.peek(1);
console.log(doc?.title); // "Intro"
```

### **Example — Cache miss**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = Doc.peek(999);
console.log(doc); // null
```

---

## **7.5 `Model.select(id)`**

### **Signature**

```js
static select(id)
```

### **Parameters**

| Parameter | Type  | Default | Required | Meaning                |
| --------- | ----- | ------: | -------- | ---------------------- |
| `id`      | `any` |       — | Yes      | Primary key to observe |

### **Returns**

A function that returns:

* model instance
* or `null`

### **Side Effects**

None at registration time beyond asking the cache for a selector.

### **Throws**

Depends on whether the cache implements `select()`.

### **Runtime Environment**

Depends on cache implementation.

### **Behavior**

The returned function reads the raw cached value and converts it into a model instance via `from()`.

### **Example — Reactive-style lookup**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

Doc.upsert({ id: 1, title: "Intro" });

const selectedDoc = Doc.select(1);

console.log(selectedDoc()?.title); // "Intro"
```

### **Example — Null until data exists**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const selectedDoc = Doc.select(5);
console.log(selectedDoc()); // null

Doc.upsert({ id: 5, title: "Later" });
console.log(selectedDoc()?.title); // "Later"
```

> **Tip**
> `select()` is the static API that most naturally bridges cache-backed models into signal-style or reactive read flows.

---

# **8. Static Fetching APIs**

These methods load records from remote endpoints and normalize them into cached model instances.

---

## **8.1 `Model.find(id, opts = {})`**

### **Signature**

```js
static async find(id, opts = {})
```

### **Parameters**

| Option    | Type                       |     Default | Meaning                                | Notes                                |
| --------- | -------------------------- | ----------: | -------------------------------------- | ------------------------------------ |
| `force`   | `boolean`                  |     `false` | Skip cache-first shortcut              | Still uses in-flight de-duplication  |
| `signal`  | `AbortSignal \| undefined` | `undefined` | Abort controller signal                | Passed to `request()`                |
| `headers` | `object \| undefined`      | `undefined` | Extra request headers                  | Passed to `request()`                |
| `ttlMs`   | `number \| undefined`      | `undefined` | TTL metadata for resulting cache write | Overrides `cacheTtlMs` for this call |

### **Returns**

A model instance.

### **Side Effects**

* may read from cache
* may add/remove an entry in `_inflight`
* may perform an HTTP request
* writes normalized raw data into cache on success
* may hydrate an existing identity instance

### **Throws**

* `Error` if no endpoint is configured or no fetch mechanism exists
* `HttpError` for non-OK responses when using built-in `request()`
* any error thrown by a custom `fetcher`

### **Runtime Environment**

Requires either:

* a working global `fetch()`, or
* a custom `static fetcher`

---

### **Behavior Summary**

`find()` is:

* **cache-first** by default
* **network de-duplicated**
* **identity-aware**
* **cache-writing on success**

### **Example — Basic cache-first lookup**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = await Doc.find(1);
console.log(doc.id()); // 1
```

### **Example — Force refresh with headers**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const controller = new AbortController();

const doc = await Doc.find(1, {
  force: true,
  signal: controller.signal,
  headers: {
    "Accept": "application/json"
  },
  ttlMs: 30_000
});

console.log(doc.title);
```

> **Important**
> If the server returns a payload without a primary key, `find()` still tries to return `from(data, { exists: true })` even though `upsert()` would return `null`.

---

## **8.2 `Model.findByRouteKey(routeValue, opts = {})`**

### **Signature**

```js
static async findByRouteKey(routeValue, opts = {})
```

### **Parameters**

Same option shape as `find()`.

| Option    | Type                       |     Default | Meaning                             | Notes                                  |
| --------- | -------------------------- | ----------: | ----------------------------------- | -------------------------------------- |
| `force`   | `boolean`                  |     `false` | Ignore cached route-key mapping hit | Falls back to `find(routeValue, opts)` |
| `signal`  | `AbortSignal \| undefined` | `undefined` | Abort signal                        | Passed through to `find()`             |
| `headers` | `object \| undefined`      | `undefined` | Request headers                     | Passed through to `find()`             |
| `ttlMs`   | `number \| undefined`      | `undefined` | TTL for cache writes                | Passed through to `find()`             |

### **Returns**

A model instance.

### **Side Effects**

Same general side effects as `find()`.

### **Throws**

Same general throw behavior as `find()`.

### **Runtime Environment**

Same as `find()`.

---

### **Behavior Summary**

1. check cached route-key → id mapping
2. if found and not forced, try `peek(id)`
3. otherwise call `find(routeValue, opts)`

### **Example — Slug-based lookup**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const doc = await Doc.findByRouteKey("intro-to-rawnode");
console.log(doc.slug); // "intro-to-rawnode"
```

### **Example — Reuse route index after `upsert()`**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

Doc.upsert({
  id: 1,
  slug: "intro-to-rawnode",
  title: "Intro"
});

const doc = await Doc.findByRouteKey("intro-to-rawnode");
console.log(doc.id()); // 1
```

> **Warning**
> The default fallback strategy treats `routeValue` as a valid `showUrl()` identifier. If your API uses a different URL pattern for slugs, override `showUrl()`.

---

## **8.3 `Model.list(params = {}, opts = {})`**

### **Signature**

```js
static async list(params = {}, opts = {})
```

### **Parameters**

#### **`params`**

Plain object converted to a query string.

#### **`opts`**

| Option    | Type                       |     Default | Meaning                           | Notes                  |
| --------- | -------------------------- | ----------: | --------------------------------- | ---------------------- |
| `signal`  | `AbortSignal \| undefined` | `undefined` | Abort signal                      | Passed to `request()`  |
| `headers` | `object \| undefined`      | `undefined` | Extra request headers             | Passed to `request()`  |
| `ttlMs`   | `number \| undefined`      | `undefined` | TTL for each cached result record | Overrides `cacheTtlMs` |

### **Returns**

Always an array of model instances.

### **Side Effects**

* performs an HTTP request
* writes returned raw records into cache when possible
* may hydrate existing identity instances

### **Throws**

Same low-level throw behavior as `find()`.

### **Runtime Environment**

Requires global `fetch()` or custom `fetcher`.

---

### **Behavior Summary**

* arrays become arrays of instances
* objects become a one-item array if upsertable
* anything else becomes `[]`

### **Example — Simple collection request**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const docs = await Doc.list({ page: 1, limit: 20 });
console.log(Array.isArray(docs)); // true
```

### **Example — Repeated query params from arrays**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const docs = await Doc.list({
  tag: ["js", "reactive"],
  page: 2
});

// URL shape:
// /api/docs?tag=js&tag=reactive&page=2
console.log(docs.length);
```

> **Note**
> `list()` does not implement built-in in-flight de-duplication the way `find()` does.

---

## **8.4 `Model.query(params = {})`**

### **Signature**

```js
static query(params = {})
```

### **Parameters**

| Parameter | Type     | Default | Required | Meaning                  |
| --------- | -------- | ------: | -------- | ------------------------ |
| `params`  | `object` |    `{}` | No       | Initial query parameters |

### **Returns**

A `ModelQuery` instance.

### **Side Effects**

None.

### **Throws**

No intentional throws.

### **Runtime Environment**

Environment-agnostic until executed.

### **Example — Start a fluent query**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const q = Doc.query({ status: "published" });
console.log(q.params.status); // "published"
```

### **Example — Execute fluent query**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const docs = await Doc
  .query()
  .where("status", "published")
  .page(2)
  .limit(10)
  .get();

console.log(docs.length);
```

---

# **9. URL and HTTP APIs**

These are the low-level URL and request helpers used by the fetching pipeline.

---

## **9.1 `Model.indexUrl()`**

### **Signature**

```js
static indexUrl()
```

### **Returns**

Normalized endpoint string.

### **Side Effects**

None.

### **Throws**

`Error` when `static endpoint` is empty or missing.

### **Runtime Environment**

Environment-agnostic.

### **Behavior**

* trims trailing slashes
* does not append anything else

### **Example — Normalization**

```js
class Doc extends Model {
  static endpoint = "/api/docs/";
}

console.log(Doc.indexUrl()); // "/api/docs"
```

### **Example — Missing endpoint**

```js
class Doc extends Model {}

try {
  Doc.indexUrl();
} catch (err) {
  console.error(err.message);
  // [Model:Doc] static endpoint is required
}
```

---

## **9.2 `Model.showUrl(key)`**

### **Signature**

```js
static showUrl(key)
```

### **Parameters**

| Parameter | Type  | Default | Required | Meaning                                           |
| --------- | ----- | ------: | -------- | ------------------------------------------------- |
| `key`     | `any` |       — | Yes      | Route key or identifier to append to `indexUrl()` |

### **Returns**

Item URL string.

### **Side Effects**

None.

### **Throws**

May throw indirectly if `indexUrl()` throws.

### **Runtime Environment**

Environment-agnostic.

### **Behavior**

Uses:

* `indexUrl()`
* `encodeURIComponent()`
* slash normalization

### **Example — Numeric ID**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

console.log(Doc.showUrl(5)); // "/api/docs/5"
```

### **Example — Slug with spaces**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

console.log(Doc.showUrl("hello world"));
// "/api/docs/hello%20world"
```

---

## **9.3 `Model.request(method, url, opts = {})`**

### **Signature**

```js
static async request(method, url, opts = {})
```

### **Parameters**

| Option        | Type                       |         Default | Meaning               | Notes                                                |
| ------------- | -------------------------- | --------------: | --------------------- | ---------------------------------------------------- |
| `body`        | `any`                      |     `undefined` | Request body          | JSON-stringified unless already string or `FormData` |
| `headers`     | `object`                   |            `{}` | Request headers       | Mutated into a new local object                      |
| `credentials` | `RequestCredentials`       | `'same-origin'` | Fetch credential mode | Only used by built-in fetch path                     |
| `signal`      | `AbortSignal \| undefined` |     `undefined` | Abort signal          | Passed to fetch                                      |

### **Returns**

Parsed response payload:

* object / array for JSON responses
* string for non-JSON text responses
* `null` when parsing fails or body is empty

### **Side Effects**

Performs an HTTP request unless a custom `fetcher` fully replaces that behavior.

### **Throws**

* `Error('[Model] global fetch() is not available')` if no fetcher and no global fetch
* `HttpError` for non-OK responses in the built-in fetch path
* any error thrown by custom `fetcher`

### **Runtime Environment**

Needs either:

* global `fetch()`, or
* custom `fetcher`

---

### **Built-in Request Rules**

#### **Body handling**

* `FormData` is passed through untouched
* plain objects are JSON-stringified
* string bodies stay strings
* `Content-Type: application/json` is added only for non-`FormData` bodies when not already provided

#### **Response parsing**

* JSON content type → `res.json()`
* everything else → `res.text()`
* parser failures become `null`

#### **Error conversion**

Non-OK responses become:

```js
new HttpError(res.status, message, payload)
```

Where `message` prefers `payload.message` when available.

### **Example — Low-level request**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const payload = await Doc.request("GET", "/api/docs?limit=5", {
  headers: {
    "Accept": "application/json"
  }
});

console.log(payload);
```

### **Example — `FormData` upload**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const form = new FormData();
form.append("title", "New document");
form.append("file", new Blob(["hello"]), "hello.txt");

const payload = await Doc.request("POST", "/api/docs", {
  body: form
});

console.log(payload);
```

> **Warning**
> If you assign a custom `fetcher`, none of the built-in JSON serialization, response parsing, or `HttpError` conversion runs automatically.

---

# **10. Identity Map APIs**

These APIs control the in-memory identity layer.

---

## **10.1 Identity Option Table**

The `identity()` method accepts either a boolean or an options object.

| Option          | Type      | Default | Meaning                                         | Notes                              |
| --------------- | --------- | ------: | ----------------------------------------------- | ---------------------------------- |
| `enabled`       | `boolean` |  `true` | Turn identity-map reuse on/off                  | Boolean shorthand also supported   |
| `subscribe`     | `boolean` |  `true` | Subscribe live instances to cache updates       | Requires cache `subscribe()`       |
| `preserveDirty` | `boolean` |  `true` | Avoid overwriting dirty fields during hydration | Applies to identity hydration only |

---

## **10.2 `Model.identity(onOrOpts = true)`**

### **Signature**

```js
static identity(onOrOpts = true)
```

### **Parameters**

* `boolean`, or
* options object shown above

### **Returns**

The class itself.

### **Side Effects**

Mutates per-subclass identity configuration.

### **Throws**

No intentional throws.

### **Runtime Environment**

Environment-agnostic.

### **Example — Disable identity reuse**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

Doc.identity(false);

const a = Doc.from({ id: 1, title: "A" });
const b = Doc.from({ id: 1, title: "A" });

console.log(a === b); // false
```

### **Example — Keep reuse, disable dirty preservation**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

Doc.identity({
  enabled: true,
  subscribe: true,
  preserveDirty: false
});
```

---

## **10.3 `Model.identityEnabled()`**

### **Signature**

```js
static identityEnabled()
```

### **Returns**

`boolean`

### **Side Effects**

None.

### **Throws**

No intentional throws.

### **Example**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

console.log(Doc.identityEnabled()); // true by default
Doc.identity(false);
console.log(Doc.identityEnabled()); // false
```

---

## **10.4 `Model.getIdentity(id)`**

### **Signature**

```js
static getIdentity(id)
```

### **Returns**

* existing live instance
* or `null`

### **Side Effects**

None.

### **Throws**

No intentional throws.

### **Example**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

Doc.from({ id: 1, title: "Intro" });

const doc = Doc.getIdentity(1);
console.log(doc?.title); // "Intro"
```

### **Example — Miss**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

console.log(Doc.getIdentity(999)); // null
```

---

## **10.5 `Model.forgetIdentity(id)`**

### **Signature**

```js
static forgetIdentity(id)
```

### **Returns**

`undefined`

### **Side Effects**

* unsubscribes any attached cache listener for that identity
* removes the live instance from the identity map

### **Throws**

No intentional throws.

### **Example**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

Doc.from({ id: 1, title: "Intro" });

console.log(!!Doc.getIdentity(1)); // true
Doc.forgetIdentity(1);
console.log(Doc.getIdentity(1)); // null
```

---

## **10.6 `Model.clearIdentityMap()`**

### **Signature**

```js
static clearIdentityMap()
```

### **Returns**

`undefined`

### **Side Effects**

* unsubscribes all identity subscriptions
* clears all live instances for the subclass

### **Throws**

No intentional throws.

### **Example**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

Doc.from({ id: 1, title: "A" });
Doc.from({ id: 2, title: "B" });

Doc.clearIdentityMap();

console.log(Doc.getIdentity(1)); // null
console.log(Doc.getIdentity(2)); // null
```

> **Tip**
> `clearIdentityMap()` is useful in test suites, hot-reload flows, or after a hard auth/session boundary change.

---

# **11. Event APIs**

These methods provide lifecycle hooks at the class level.

---

## **11.1 Confirmed Lifecycle Events Emitted by This File**

| Event      | Triggered By         | Listener Arguments  |
| ---------- | -------------------- | ------------------- |
| `hydrated` | `from()`             | `(model, raw)`      |
| `saving`   | instance `.save()`   | `(model)`           |
| `saved`    | instance `.save()`   | `(model, response)` |
| `deleting` | instance `.delete()` | `(model)`           |
| `deleted`  | instance `.delete()` | `(model)`           |

> **Note**
> The event system itself accepts any event string. The table above lists the event names this file is confirmed to emit.

---

## **11.2 `Model.on(event, fn)`**

### **Signature**

```js
static on(event, fn)
```

### **Parameters**

| Parameter | Type       | Default | Required | Meaning           |
| --------- | ---------- | ------: | -------- | ----------------- |
| `event`   | `string`   |       — | Yes      | Event name        |
| `fn`      | `function` |       — | Yes      | Listener callback |

### **Returns**

The class itself.

### **Side Effects**

Registers the callback inside the internal event registry.

### **Throws**

No intentional throws.

### **Runtime Environment**

Environment-agnostic.

### **Behavior**

* trims the event string
* ignores empty event names
* ignores non-function listeners
* stores handlers in a `Set`, so the same function will not duplicate within one set

### **Example — Listen for saves**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const logSaved = (doc) => {
  console.log("Saved:", doc.id());
};

Doc.on("saved", logSaved);
```

### **Example — Listen for hydration**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

Doc.on("hydrated", (doc, raw) => {
  console.log("Hydrated title:", raw.title);
});

Doc.from({ id: 1, title: "Intro" });
```

---

## **11.3 `Model.off(event, fn)`**

### **Signature**

```js
static off(event, fn)
```

### **Returns**

The class itself.

### **Side Effects**

Removes the given listener from the event set if present.

### **Throws**

No intentional throws.

### **Example**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const handler = (doc) => console.log(doc.id());

Doc.on("saved", handler);
Doc.off("saved", handler);
```

### **Example — Safe no-op removal**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

Doc.off("saved", () => {});
// no error
```

---

## **11.4 `Model.emit(event, ...args)`**

### **Signature**

```js
static async emit(event, ...args)
```

### **Returns**

Promise resolving after all listeners have run.

### **Side Effects**

Runs registered handlers sequentially.

### **Throws**

Listener failures are caught and logged with `console.warn`; `emit()` does not intentionally reject because one handler fails.

### **Runtime Environment**

Environment-agnostic.

### **Behavior**

* trims event name
* exits early if no listeners
* awaits promise-returning handlers
* continues after handler failures

### **Example — Manual emit**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

Doc.on("custom", async (value) => {
  console.log("Got:", value);
});

await Doc.emit("custom", 123);
```

### **Example — Async listener ordering**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

Doc.on("custom", async () => {
  await new Promise(r => setTimeout(r, 10));
  console.log("first");
});

Doc.on("custom", () => {
  console.log("second");
});

await Doc.emit("custom");
// Logs in registration order
```

> **Warning**
> Because `_events` is a static `Map` inherited from the base class and not re-initialized per subclass in this file, subclasses share the same underlying registry unless you explicitly shadow `_events` yourself. In practice, use distinct event names carefully and register listeners intentionally.

---

# **12. Store Param Binding API**

`bindParam()` is the static bridge between `Model` and Store-based route-param resolution.

---

## **12.1 `Model.bindParam(paramName, opts = {})`**

### **Signature**

```js
static bindParam(paramName, opts = {})
```

### **Parameters**

| Option       | Type                              |     Default | Meaning                                   | Notes                                               |
| ------------ | --------------------------------- | ----------: | ----------------------------------------- | --------------------------------------------------- |
| `routeParam` | `string`                          | `this.rk()` | Route field name / alias                  | First priority                                      |
| `alias`      | `string`                          |           — | Alternate way to specify route param name | Used if `routeParam` is absent                      |
| `field`      | `string`                          |           — | Alternate way to specify route param name | Used if `routeParam` and `alias` are absent         |
| `where`      | `RegExp \| function \| undefined` | `undefined` | Constraint for accepted raw route values  | Passed through to `Store.param()`                   |
| `ttlMs`      | `number \| undefined`             | `undefined` | Cache TTL for model loading               | Passed to `findByRouteKey()` and Store registration |

### **Parameters Table**

| Parameter   | Type     | Default | Required | Meaning                    |
| ----------- | -------- | ------: | -------- | -------------------------- |
| `paramName` | `string` |       — | Yes      | Canonical Store param name |
| `opts`      | `object` |    `{}` | No       | Binding configuration      |

### **Returns**

The class itself.

### **Side Effects**

Registers a param resolver on the active Store.

### **Throws**

* `Error` if `Store.param(...)` is unavailable
* `Error` if `paramName` is empty

### **Runtime Environment**

Requires a Store implementation compatible with the provided `Store.js` contract.

---

## **12.2 Confirmed Behavior**

`bindParam()` registers a Store param resolver that:

1. resolves incoming raw route values via `findByRouteKey(raw, { ttlMs })`
2. disables Store-side caching by passing `cache: 'none'`
3. registers route aliases
4. provides a reverse serialization `key(model)` function

This is a very important design choice.

### **Why `cache: 'none'` is used**

The method explicitly avoids Store-level caching of live model instances, because `Model` wants the persistent/shared layer to contain **raw payloads**, not class instances.

That keeps:

* persistence cleaner
* broadcast safer
* model hydration predictable

---

## **12.3 Example — Bind slug param**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

Doc.bindParam("doc", {
  routeParam: "slug"
});
```

This says:

* canonical Store param name is `"doc"`
* route param alias is `"slug"`
* incoming `"slug"` values should resolve through `Doc.findByRouteKey(...)`

---

## **12.4 Example — Bind with validation and TTL**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

Doc.bindParam("doc", {
  routeParam: "slug",
  ttlMs: 60_000,
  where: /^[a-z0-9-]+$/i
});
```

This adds:

* a slug constraint
* a 60-second TTL hint for model cache writes

---

## **12.5 Example — Reverse serialization through Store**

```js
import { Model } from "./Model.js";
import { store } from "./Store.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

Doc.bindParam("doc", {
  routeParam: "slug"
});

const doc = Doc.from({
  id: 1,
  slug: "intro-to-rawnode",
  title: "Intro"
});

console.log(store.serializeParam("slug", doc));
// "intro-to-rawnode"
```

---

# **13. `ModelQuery` Reference**

`ModelQuery` is a separate export, but it belongs naturally in the static API chapter because `Model.query()` is how you usually create it.

---

## **13.1 Signature**

```js
export class ModelQuery {
  constructor(ModelClass, params = {})
  where(key, value)
  page(n)
  limit(n)
  async get(opts = {})
  async first(opts = {})
}
```

---

## **13.2 Constructor**

### **Signature**

```js
new ModelQuery(ModelClass, params = {})
```

### **Parameters**

| Parameter    | Type           | Default | Required | Meaning                           |
| ------------ | -------------- | ------: | -------- | --------------------------------- |
| `ModelClass` | `typeof Model` |       — | Yes      | Model subclass to execute against |
| `params`     | `object`       |    `{}` | No       | Initial query params              |

### **Returns**

A `ModelQuery` instance.

---

## **13.3 `where(key, value)`**

### **Signature**

```js
where(key, value)
```

### **Returns**

The same `ModelQuery` instance.

### **Behavior**

Assigns:

```js
this.params[String(key)] = value
```

### **Example**

```js
const q = Doc.query().where("status", "published");
console.log(q.params.status); // "published"
```

---

## **13.4 `page(n)`**

### **Signature**

```js
page(n)
```

### **Returns**

The same `ModelQuery` instance.

### **Behavior**

Assigns `this.params.page = n`.

---

## **13.5 `limit(n)`**

### **Signature**

```js
limit(n)
```

### **Returns**

The same `ModelQuery` instance.

### **Behavior**

Assigns `this.params.limit = n`.

---

## **13.6 `get(opts = {})`**

### **Signature**

```js
async get(opts = {})
```

### **Returns**

Array of model instances.

### **Behavior**

Delegates directly to:

```js
this.Model.list(this.params, opts)
```

### **Example**

```js
const rows = await Doc
  .query({ status: "published" })
  .page(2)
  .limit(5)
  .get();
```

---

## **13.7 `first(opts = {})`**

### **Signature**

```js
async first(opts = {})
```

### **Returns**

* first model instance
* or `null`

### **Behavior**

Executes `get(opts)` and returns `rows[0] || null`.

### **Example**

```js
const firstDoc = await Doc
  .query()
  .where("status", "published")
  .first();

console.log(firstDoc?.title);
```

> **Note**
> `ModelQuery` does not clone `params` between chained calls. It mutates its own internal params object.

---

# **14. Advanced Examples**

This section combines multiple static APIs into realistic flows.

---

## **14.1 Example — Cache-first fetch with route key**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

// Seed from SSR or preloaded data
Doc.upsert({
  id: 10,
  slug: "architecture",
  title: "Architecture Guide"
});

// Later in the app
const doc = await Doc.findByRouteKey("architecture");

console.log(doc.id());    // 10
console.log(doc.title);   // "Architecture Guide"
```

### **Why this works**

* `upsert()` writes the raw record
* `upsert()` also writes a route-key → id mapping
* `findByRouteKey()` reuses that mapping
* no network request is needed unless forced

---

## **14.2 Example — Identity-aware repeated materialization**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
}

const first = Doc.from({ id: 1, title: "One" });
const second = Doc.peek(1) || Doc.from({ id: 1, title: "One" });

console.log(first === second); // true once cache/identity align
```

### **Best practice**

When you want model reuse:

* leave identity enabled
* use `from()`, `upsert()`, `peek()`, `find()`, or `select()`
* do not manually construct many duplicate instances with `new`

---

## **14.3 Example — Custom fetcher for SSR or non-browser transport**

```js
import { Model, HttpError } from "./Model.js";

class Doc extends Model {
  static endpoint = "https://example.com/api/docs";

  static fetcher = async (method, url, opts = {}) => {
    const res = await fetch(url, {
      method,
      headers: {
        "Accept": "application/json",
        ...(opts.headers || {})
      },
      body: opts.body == null ? undefined : JSON.stringify(opts.body),
      signal: opts.signal
    });

    const payload = await res.json().catch(() => null);

    if (!res.ok) {
      throw new HttpError(res.status, payload?.message || res.statusText, payload);
    }

    return payload;
  };
}

const docs = await Doc.list({ page: 1 });
console.log(docs.length);
```

### **Best practice**

If you override `fetcher`, keep its behavior consistent with the built-in `request()` path unless you intentionally want different semantics.

---

## **14.4 Example — Store route binding plus reverse serialization**

```js
import { Model } from "./Model.js";
import { store } from "./Store.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

Doc.bindParam("doc", {
  routeParam: "slug",
  where: /^[a-z0-9-]+$/i
});

const doc = Doc.from({
  id: 1,
  slug: "enterprise-docs",
  title: "Enterprise Docs"
});

const routeValue = store.serializeParam("slug", doc);
console.log(routeValue); // "enterprise-docs"
```

---

# **15. Edge Cases and Gotchas**

These are the static-side behaviors most likely to surprise even experienced users.

---

## **15.1 `make()` does not force `exists = false` if the PK is already present**

```js
const doc = Doc.make({ id: 1 });
console.log(doc.exists); // true
```

### **Why**

The constructor treats the presence of the primary key as evidence that the record exists.

---

## **15.2 Custom `fetcher` bypasses built-in request behavior**

If `static fetcher` is defined:

* built-in JSON serialization does not run
* built-in response parsing does not run
* built-in `HttpError` creation does not run

That is powerful, but it shifts responsibility to your code.

---

## **15.3 `list()` returns `[]` for object payloads that cannot be upserted**

If the server returns an object without a primary key, `list()` wraps `upsert(...)` in an array and filters falsy values, resulting in an empty array.

This differs from `find()`, which falls back to `from(...)` and may still return a model instance.

---

## **15.4 Route-key fetching assumes default `showUrl()` works**

`findByRouteKey()` eventually falls back to `find(routeValue, opts)`, which means the route value becomes the item identifier in `showUrl()`.

If your backend expects a different URL pattern for route keys, override `showUrl()`.

---

## **15.5 Event registry is not isolated per subclass in this file**

Unlike the identity map, the `_events` `Map` is not re-created per subclass by the code shown here.

That means listeners registered on one subclass may share the same underlying registry object as another subclass unless you shadow `_events` manually.

### **Practical recommendation**

* use lifecycle listeners carefully
* unregister listeners you no longer need
* prefer app-level discipline over assuming strong subclass isolation here

---

## **15.6 In-flight tracking is shared structurally, but keyed by model name**

`_inflight` is also an inherited `Map`, but its keys include `modelName()`, which provides practical separation between model types.

This is much safer than the event case, but it is still worth knowing.

---

# **16. Summary**

This chapter documented the entire **static side** of `Model.js` and the exported **`HttpError`** and **`ModelQuery`** classes.

The most important takeaways are:

### **1. Static configuration defines the model’s identity**

`endpoint`, `primaryKey`, `routeKeyName`, `cache`, `store`, and `fetcher` determine how the subclass behaves.

### **2. `from()` and `upsert()` are the raw-to-live bridge**

They convert server-shaped data into cached records and live model instances.

### **3. `find()` is the main loader**

It is cache-first, in-flight de-duplicated, and identity-aware.

### **4. `request()` is a real extension point**

It is low-level and powerful, especially when replaced by a custom `fetcher`.

### **5. Identity is first-class**

You can enable, disable, inspect, and clear it explicitly.

### **6. Router/store integration is deliberate**

`bindParam()` exists specifically to keep route-param resolution ergonomic without polluting persistence with live instances.

The next chapter moves to the **instance API**: attribute access, dirty tracking, serialization, commit/rollback, refresh/save/delete, and the proxy-backed developer experience.

---

Reply: **“Begin Chapter 4”** to continue.

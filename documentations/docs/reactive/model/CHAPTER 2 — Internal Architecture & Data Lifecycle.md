# **RawNode Reactive — `core/Model.js` Documentation**

## **CHAPTER 2 — Internal Architecture & Data Lifecycle**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

Chapter 1 established what `Model.js` is and why it exists.

This chapter explains **how it actually works internally**:

* how raw payloads enter the system
* how cache and live instances stay separate
* how the identity map reuses objects
* how dirty tracking interacts with hydration
* how requests, URLs, events, and store bindings fit together

If Chapter 1 answered **“Why use this module?”**, Chapter 2 answers **“What machinery powers it?”**

---

# **2. The Architectural Core**

`Model.js` is built around a deliberate two-layer design:

### **Layer A — Raw data cache**

This layer stores **plain JSON-like objects** keyed by model identity.

### **Layer B — Live model instances**

This layer creates **rich objects with methods** such as:

* `.save()`
* `.delete()`
* `.refresh()`
* `.commit()`
* `.rollback()`
* `.isDirty()`

The code does **not** collapse these into a single concept.

That separation is the foundation of the file.

---

## **Why this split matters**

If the cache stored live instances directly, several things would become harder or riskier:

* persistence would serialize class instances instead of plain data
* cross-tab synchronization would transport object graphs rather than payloads
* cache hydration would become more fragile
* router/store integrations could accidentally persist runtime-only methods and state

Instead, `Model.js` keeps the cache **data-shaped** and the live objects **behavior-shaped**.

That is the single most important idea in the module.

---

# **3. High-Level Lifecycle**

Below is the full lifecycle in one view.

```text
Subclass defines static config
(endpoint, keys, cache behavior, fetcher, etc.)
                │
                ▼
Caller invokes Model API
(find / list / from / make / query / bindParam)
                │
                ▼
If network is needed:
  request(method, url, opts)
                │
                ▼
Server payload received
                │
                ▼
_ingestPayload(payload)
unwraps common API envelopes
                │
                ▼
upsert(raw)
writes plain object into cache
and routeKey -> id index
                │
                ▼
from(raw)
returns a Model instance
  ├─ reuse existing identity-map instance
  └─ or create a fresh one
                │
                ▼
Instance lifecycle
(read / set / dirty / save / refresh / delete)
                │
                ▼
Optional cache subscription
keeps identity-map instance hydrated
```

This design means the module is simultaneously:

* a **transport adapter**
* a **cache adapter**
* an **identity layer**
* a **stateful record object**
* a **router/store bridge**

without requiring a giant runtime.

---

# **4. The Core Utility Functions**

Before the exported classes begin, the file defines a handful of small helper functions. These are not exported, but they explain a lot about the module’s behavior.

---

## **4.1 `isPlainObject(v)`**

This helper checks whether a value is a plain object by confirming:

* the value is truthy
* its type is `"object"`
* its prototype is exactly `Object.prototype`

### **Why it exists**

The constructor wants to treat plain attribute objects cleanly and avoid assuming every object-like input is a normal JSON shape.

### **Behavior**

```js
isPlainObject({})           // true
isPlainObject([])           // false
isPlainObject(new Date())   // false
isPlainObject(null)         // false
```

This matters in the constructor, where `_attrs` is initialized from the incoming object.

---

## **4.2 `cloneJsonSafe(v)`**

This helper performs a best-effort clone for JSON-like state.

### **Cloning strategy order**

1. Use `structuredClone(v)` if available
2. Fall back to `JSON.parse(JSON.stringify(v))`
3. Fall back again to:

   * `slice()` for arrays
   * shallow spread for plain objects
   * direct return for everything else

### **Why it exists**

The model keeps two snapshots:

* `_attrs` → current working state
* `_original` → original committed state

Those should not accidentally share references when possible.

### **Important implication**

This module is clearly designed for **JSON-ish data**, not arbitrary class graphs.

That aligns with the file’s own comment that cache persistence is meant for JSON-safe state.

> **Note**
> This is not a deep clone of every possible JavaScript type. It is a practical, browser-friendly clone strategy for application payloads.

---

## **4.3 `encodePathSegment(x)`**

This helper calls:

```js
encodeURIComponent(String(x ?? ''))
```

### **Why it exists**

`showUrl(key)` builds URLs by joining the resource endpoint and a dynamic identifier. Keys must be safely encoded as path segments.

### **Example**

```js
encodePathSegment("hello world")  // "hello%20world"
encodePathSegment("a/b")          // "a%2Fb"
```

This is a quiet but important safety feature.

---

## **4.4 `joinUrl(a, b)`**

This helper trims trailing slashes from the left part and leading slashes from the right part, then joins them with exactly one slash.

### **Examples**

```js
joinUrl("/api/docs/", "/123")     // "/api/docs/123"
joinUrl("/api/docs", "123")       // "/api/docs/123"
joinUrl("", "123")                // "123"
```

### **Why it exists**

It keeps `indexUrl()` and `showUrl()` deterministic regardless of whether the endpoint contains trailing slashes.

---

## **4.5 `toQueryString(obj)`**

This helper converts an object into a query string using `URLSearchParams`.

### **Rules**

* non-objects return `""`
* `null` and `undefined` values are skipped
* arrays become repeated keys
* scalar values are stringified
* empty results return `""`
* non-empty results return a leading `?`

### **Examples**

```js
toQueryString({ page: 2, q: "rawnode" })
// "?page=2&q=rawnode"

toQueryString({ tag: ["js", "reactive"] })
// "?tag=js&tag=reactive"

toQueryString({ q: null, page: 1 })
// "?page=1"
```

### **Architectural role**

`Model.list(params)` relies on this helper. `ModelQuery` indirectly relies on it too.

---

# **5. Export 1 — `HttpError`**

`HttpError` is the module’s small but important error type.

## **Signature**

```js
class HttpError extends Error {
  constructor(status, message, payload)
}
```

## **Stored properties**

* `name = "HttpError"`
* `status`
* `payload`

## **Why it exists**

When a network request returns a non-OK response, the module does not throw a generic `Error`. It throws a structured `HttpError`, carrying:

* the HTTP status
* a human message
* the parsed response payload, if any

That makes failure handling much better in UI and controller code.

### **Example**

```js
try {
  await Doc.find(9999);
} catch (err) {
  if (err instanceof HttpError) {
    console.log(err.status);
    console.log(err.payload);
  }
}
```

### **Message selection logic**

If the response payload is an object with a `message` field, that message is used. Otherwise, the browser response `statusText` is used.

This is a practical compromise:

* preserve server-provided messages when available
* still surface reasonable errors when the payload is not structured

---

# **6. Export 2 — `Model`: Static Architecture**

The `Model` class has two large halves:

* **static behavior** for class-level operations
* **instance behavior** for record-level operations

This section focuses on the static half first.

---

## **6.1 Class-level configuration**

A subclass customizes the base model through static properties.

| Static Property |        Default | Purpose                                           |
| --------------- | -------------: | ------------------------------------------------- |
| `type`          |         `null` | Model name override; otherwise class name is used |
| `endpoint`      |           `''` | Base collection endpoint, such as `/api/docs`     |
| `primaryKey`    |         `'id'` | Primary identifier field                          |
| `routeKeyName`  |         `null` | Route key field; falls back to primary key        |
| `cachePrefix`   |      `'model'` | Namespace prefix used in cache keys               |
| `cacheTtlMs`    |         `null` | Optional per-record TTL override                  |
| `useProxy`      |         `true` | Enables proxy-based attribute access              |
| `store`         | `defaultStore` | Store object used for cache and param binding     |
| `cache`         |         `null` | Explicit cache override                           |
| `fetcher`       |         `null` | Optional request override function                |
| `_inflight`     |    `new Map()` | Tracks de-duplicated pending reads                |
| `_events`       |    `new Map()` | Stores event listeners                            |

### **Interpretation**

These are not random options. Together they define the model’s identity, storage strategy, URL behavior, and transport mechanism.

---

## **6.2 Identity helpers**

Several small static helpers normalize the model’s identity system.

### **`modelName()`**

Returns:

1. `this.type`
2. else `this.name`
3. else `"Model"`

### **`pk()`**

Returns `this.primaryKey || "id"`.

### **`rk()`**

Returns `this.routeKeyName || this.pk()`.

These methods let the rest of the class stay consistent even if subclasses override their keys.

### **Example**

```js
class Doc extends Model {
  static primaryKey = "uuid";
  static routeKeyName = "slug";
}

Doc.pk(); // "uuid"
Doc.rk(); // "slug"
```

---

## **6.3 Store and cache resolution**

### **`getStore()`**

Returns `this.store || defaultStore`.

### **`getCache()`**

Returns the first available of:

1. `this.cache`
2. `this.getStore().models`
3. `this.getStore().cache`

### **Why this matters**

The module is intentionally flexible:

* you can use the default global store
* or provide a model-specific cache
* or fall back to the store’s general cache if no dedicated `models` cache exists

This is one of the main extension points for custom setups.

---

## **6.4 Cache key generation**

### **`cacheKey(id)`**

Builds a raw-record cache key:

```js
`${cachePrefix}:${modelName}:${String(id)}`
```

### **`routeIndexKey(routeValue)`**

Builds a cache key for route-key-to-primary-key mapping:

```js
`${cachePrefix}:${modelName}:route:${String(routeValue)}`
```

### **Why there are two key systems**

The module tracks two related lookups:

1. **record cache**

   * primary key → raw object

2. **route index**

   * route key → primary key

That enables route-key lookups like slug-based access without losing the canonical primary-key cache entry.

---

## **6.5 Payload normalization**

### **`_ingestPayload(payload)`**

This method unwraps common API envelope shapes.

It follows this rule order:

1. if `payload.data != null`, return `payload.data`
2. else if `payload.item != null`, return `payload.item`
3. else return `payload`

### **Supported shapes**

```js
{ data: {...} }
{ data: [...] }
{ item: {...} }
{ id: 1, title: "..." }
```

### **Why this matters**

The model does not force a single backend payload standard. It accepts a few common patterns and normalizes them before caching or hydrating instances.

> **Note**
> This is intentionally small. The module does not attempt to interpret pagination metadata, nested resources, or arbitrary custom response schemas.

---

# **7. Identity Map: One Live Object per Primary Key**

The identity map is one of the most important systems in the file.

It ensures that, when enabled, the same model primary key points to one shared live instance within the current runtime.

---

## **7.1 What problem it solves**

Without an identity map:

* Component A fetches `Doc.find(1)` → gets object A
* Component B fetches `Doc.find(1)` later → gets object B
* changes on object A and object B drift apart

With an identity map:

* both resolve to the **same live object**
* hydration updates that same object in place
* observers and controller code stay coherent

This is classic ORM-style identity behavior, implemented in a lightweight frontend form.

---

## **7.2 Per-subclass state**

Identity state is intentionally not shared across model subclasses.

`_identityState()` ensures three per-subclass properties exist:

* `_identityCfg`
* `_identityMap`
* `_identityUnsub`

### **Default config**

```js
{
  enabled: true,
  subscribe: true,
  preserveDirty: true
}
```

### **Meaning**

* `enabled` → use identity map at all
* `subscribe` → attach cache subscriptions to keep live instances updated
* `preserveDirty` → do not overwrite unsaved local edits during hydration

This design prevents one model type from accidentally sharing state with another.

---

## **7.3 Identity API**

### **`identity(onOrOpts = true)`**

Configures the identity system.

#### **Supported forms**

```js
Doc.identity(true)
Doc.identity(false)
Doc.identity({ enabled: true, subscribe: false })
Doc.identity({ preserveDirty: false })
```

#### **Return value**

Returns the class itself for chaining.

### **`identityEnabled()`**

Returns the current boolean enabled state.

### **`getIdentity(id)`**

Returns the in-memory instance for the given ID, or `null`.

### **`forgetIdentity(id)`**

Removes the instance from the identity map and unsubscribes any cache listener tied to that identity.

### **`clearIdentityMap()`**

Clears every tracked instance and unsubscribes every listener for the subclass.

These methods are important operational controls when you want predictable runtime behavior.

---

## **7.4 Cache subscription wiring**

If identity subscriptions are enabled, `_identityAttach(id, inst)` subscribes to the raw cache entry for that record.

### **What the subscription does**

Whenever the cache entry changes:

* if the raw entry becomes `null`, forget the identity
* otherwise call `inst._identityHydrate(raw, { preserveDirty })`

### **Why this is powerful**

It lets the live instance stay synchronized with cache writes caused by:

* `upsert()`
* `find()`
* `save()`
* list results
* possibly cross-tab cache sync, depending on the underlying cache implementation

This means identity is not just about reuse. It is also about **live coherence**.

> **Warning**
> The identity map itself is **not persisted**. Only raw data in the cache is durable. The live object layer is reconstructed in memory as needed.

---

# **8. Static Event System**

`Model` includes a small class-level event system.

## **API**

* `on(event, fn)`
* `off(event, fn)`
* `emit(event, ...args)`

## **Storage**

Listeners are stored in `_events`, a `Map<string, Set<Function>>`.

## **Behavior**

* empty or invalid event names are ignored
* non-function listeners are ignored
* `emit()` runs handlers sequentially
* if a handler returns a promise, `emit()` awaits it
* if a handler throws, the module logs a warning and continues

### **Why this design matters**

This event system is intentionally simple:

* no event object class
* no propagation model
* no once-listener support
* no built-in cancellation

It exists to provide **lifecycle hooks**, not a full event bus.

---

## **8.1 Confirmed event names used by the file**

The file itself emits these events:

| Event      | Emitted When                                                       |
| ---------- | ------------------------------------------------------------------ |
| `hydrated` | A model instance is created or refreshed from raw data in `from()` |
| `saving`   | Just before an instance sends its save request                     |
| `saved`    | After a successful save request and local instance update          |
| `deleting` | Just before a delete request                                       |
| `deleted`  | After a successful delete and cache cleanup                        |

### **Important nuance**

The event system is generic, but only these event names are confirmed by the source code in this file.

---

# **9. Static Cache Pipeline**

This is the route that turns payloads into cached records and then into instances.

---

## **9.1 `make(attrs = {})`**

Creates a new instance with:

```js
new this(attrs, { exists: false })
```

### **Use case**

Create a new unsaved record intentionally.

### **Key characteristic**

This does **not** write to cache and does **not** assign identity-map membership automatically unless later passed through `from()`/`upsert()` and given a primary key.

---

## **9.2 `upsert(raw, { ttlMs } = {})`**

This is one of the central static methods.

### **What it does**

1. accepts a raw object or array
2. unwraps payload envelopes using `_ingestPayload()`
3. extracts the primary key
4. writes the raw object into cache
5. writes route-key → id mapping when available
6. returns a model instance via `from(obj, { exists: true })`

### **Array behavior**

If an array is passed, it upserts each item and returns an array of instances, filtering out falsy results.

### **TTL behavior**

If `ttlMs` is passed, it wins.
Otherwise `this.cacheTtlMs` is used if defined.
Otherwise no per-call TTL metadata is attached.

### **Critical architectural point**

`upsert()` always writes **raw JSON** into cache, never live model instances.

### **Example**

```js
const docs = Doc.upsert([
  { id: 1, slug: "a", title: "A" },
  { id: 2, slug: "b", title: "B" }
]);
```

### **What happens internally**

* `model:Doc:1` and `model:Doc:2` are cached
* route index entries are written for `"a"` and `"b"` if `routeKeyName` resolves to `slug`
* the return value is an array of `Doc` instances

---

## **9.3 `peek(id)`**

Looks into cache synchronously and returns a model instance if raw data exists.

### **Behavior**

* does not perform network I/O
* does not force refresh
* returns `null` on miss

### **Use case**

Cheap synchronous read from the cache layer.

---

## **9.4 `select(id)`**

Returns a function that itself returns either:

* a model instance
* or `null`

This wraps the underlying cache’s `select()` behavior.

### **Mental model**

The cache owns the reactive selection primitive.
`Model.select(id)` adapts it so consumers see model instances instead of raw objects.

### **Example**

```js
const selectedDoc = Doc.select(1);

// later inside reactive code
const doc = selectedDoc();
console.log(doc?.title);
```

---

# **10. Static Fetching Pipeline**

Fetching lives in three main methods:

* `find(id, opts)`
* `findByRouteKey(routeValue, opts)`
* `list(params, opts)`

---

## **10.1 `find(id, opts = {})`**

This is the canonical single-record loader.

### **Execution order**

1. if `opts.force` is not truthy:

   * call `peek(id)`
   * return cached hit immediately if found
2. build an in-flight key:

   * `find:${modelName}:${id}`
3. if that key already exists in `_inflight`, return the same promise
4. otherwise:

   * build `showUrl(id)`
   * call `request('GET', url, ...)`
   * ingest payload
   * `upsert(data, { ttlMs: opts.ttlMs })`
   * fall back to `from(data, { exists: true })` if upsert returns null
5. remove the in-flight entry in `.finally()`

### **What this gives you**

* cache-first behavior
* network de-duplication
* automatic cache writing
* automatic model hydration

### **Why the fallback exists**

If the payload does not include a primary key, `upsert()` returns `null`, so the method still tries to return an instance via `from(...)`.

That is a small but notable resilience feature.

---

## **10.2 `findByRouteKey(routeValue, opts = {})`**

This method supports slug-style or route-key-based lookup.

### **Execution order**

1. check the route index cache:

   * `routeValue -> id`
2. if an ID exists and `force` is not set:

   * attempt `peek(id)`
3. otherwise fall back to:

   * `find(routeValue, opts)`

### **Why this is elegant**

It treats route keys as first-class lookup inputs while still preserving the primary-key cache as the canonical data location.

### **Important design note**

The method assumes the default `showUrl()` strategy works for route keys too. If your API requires a different show URL pattern for slugs, the class is expected to override `showUrl()`.

---

## **10.3 `list(params = {}, opts = {})`**

This is the collection loader.

### **Execution order**

1. compute:

   ```js
   this.indexUrl() + toQueryString(params)
   ```
2. perform `request('GET', url, ...)`
3. `_ingestPayload(payload)`
4. normalize the result:

   * if array → `upsert(array)` and return instances
   * if object → upsert single object and wrap in array
   * otherwise return `[]`

### **Important observation**

`list()` always returns an array, even when the payload shape is a single object.

That makes downstream consumption predictable.

---

## **10.4 `query(params = {})`**

Returns a `new ModelQuery(this, params)`.

This is a convenience constructor for fluent list building.

It does not perform any fetch by itself.

---

# **11. URL and HTTP Mechanics**

These methods sit beneath the fetching layer and define transport behavior.

---

## **11.1 `indexUrl()`**

Returns the normalized collection endpoint.

### **Rule**

If `static endpoint` is missing or empty, it throws:

```js
[Model:<Name>] static endpoint is required
```

### **Behavior**

Trailing slashes are removed.

### **Examples**

```js
class Doc extends Model {
  static endpoint = "/api/docs/";
}

Doc.indexUrl(); // "/api/docs"
```

This method is intentionally strict. The module does not guess endpoint URLs.

---

## **11.2 `showUrl(key)`**

Returns:

```js
joinUrl(this.indexUrl(), encodePathSegment(key))
```

### **Implications**

* the endpoint is normalized
* the key is path-safe
* the method works for numeric IDs, strings, slugs, UUIDs, and anything stringifiable

### **Overriding**

If your backend expects something else, such as:

* `/api/docs/by-slug/:slug`
* `/api/v2/docs/:id/show`

then subclass `showUrl()`.

---

## **11.3 `request(method, url, opts = {})`**

This is the transport core.

### **Decision tree**

1. if `static fetcher` is a function:

   * call `fetcher(method, url, opts)`
2. else if global `fetch` is unavailable:

   * throw `Error('[Model] global fetch() is not available')`
3. else:

   * prepare headers/body
   * send browser fetch request
   * parse JSON or text response
   * throw `HttpError` on non-OK
   * return parsed payload on success

---

## **11.4 Body serialization rules**

If `opts.body` exists and is **not** a `FormData` instance:

* set `Content-Type` to `application/json` unless already provided
* stringify non-string bodies with `JSON.stringify()`

If `body` is `FormData`, the code leaves it alone and does not set JSON content type.

### **Why this is good**

It keeps standard JSON APIs easy, while still allowing multipart/form-data uploads when needed.

---

## **11.5 Fetch options**

The default fetch call uses:

```js
{
  method,
  body,
  headers,
  credentials: opts.credentials || 'same-origin',
  signal: opts.signal
}
```

### **Meaning**

* requests default to same-origin credential behavior
* cancellation is supported through `AbortSignal`
* headers are caller-extensible

---

## **11.6 Response parsing rules**

The code checks:

```js
res.headers.get('content-type')
```

Then:

* if it includes `application/json`, parse with `res.json()`
* otherwise parse with `res.text()`

Both parsing steps are wrapped with `.catch(() => null)`.

### **Meaning**

Malformed or empty bodies degrade to `null` rather than crashing the parser stage.

This makes the subsequent error path more predictable.

---

# **12. Export 2 — `Model`: Instance Architecture**

Now we move from the class-level machinery to live record objects.

---

## **12.1 Constructor state**

The constructor initializes:

* `this._attrs`
* `this._original`
* `this.exists`
* `this.errors`
* `this.meta`
* `this.relations`

### **`_attrs`**

Current working attributes.

### **`_original`**

Cloned snapshot used for dirty tracking and rollback.

### **`exists`**

Set to `true` if either:

* `opts.exists` is truthy
* or the primary key already exists in `_attrs`

### **`errors` / `meta` / `relations`**

These are initialized as empty objects regardless of whether the file fully uses them yet.

That suggests room for higher-level conventions without claiming relation loading is implemented here.

---

## **12.2 Proxy-based access**

If `static useProxy !== false`, the constructor returns:

```js
new Proxy(this, this._proxyHandler())
```

This is a major ergonomic feature.

### **What the proxy enables**

* `doc.title` reads from `_attrs.title` when no real property exists
* `doc.title = "x"` writes to `_attrs.title`
* `"title" in doc` checks `_attrs`
* enumeration includes both real properties and `_attrs` keys
* methods remain callable and properly bound

### **Behavior priority**

The proxy always prefers real instance properties/methods over `_attrs` keys.

That is important.

### **Example**

```js
const doc = new Doc({ id: 1, title: "Hello" }, { exists: true });

doc.title;         // "Hello"
doc.title = "New"; // writes into _attrs
doc.id();          // instance method, not _attrs.id
```

### **Why this design is strong**

It gives model instances a natural object feel while preserving method access and internal state safety.

> **Warning**
> If an attribute name collides with a real property or method on the instance, the real property wins.

---

# **13. `from()` and Live Instance Materialization**

`Model.from(raw, opts = {})` is where raw data becomes a live model object.

This method is the bridge between the raw cache layer and the live-object layer.

---

## **13.1 Execution path**

### **Step 1 — Reject empty values**

If `raw` is falsy, return `null`.

### **Step 2 — Reuse if already an instance**

If `raw instanceof this`, return it directly.

### **Step 3 — Normalize envelope**

Call `_ingestPayload(raw)`.

### **Step 4 — Identity decision**

Compute identity behavior:

* identity may be disabled globally
* or disabled per call with `opts.identity === false`

### **Step 5 — If identity is enabled and a primary key exists**

* try to find existing live instance
* if found:

  * call `_identityHydrate(...)`
  * ensure subscription is attached
  * emit `hydrated`
  * return existing instance
* otherwise:

  * construct new instance
  * register it in identity map
  * attach cache subscription
  * emit `hydrated`
  * return it

### **Step 6 — If identity is disabled or no PK exists**

Create and return a fresh instance, emit `hydrated`, and stop there.

---

## **13.2 Why `from()` is so central**

Almost everything routes through it eventually:

* `peek()`
* `select()`
* `upsert()`
* `find()`
* `list()`

That means `from()` is where the model’s object identity policy actually lives.

---

# **14. Hydration Strategy and Dirty Preservation**

`_identityHydrate(raw, { preserveDirty = true, exists, meta } = {})` updates an existing live instance in place.

This method is subtle and very important.

---

## **14.1 What it always does first**

* unwrap payload through `_ingestPayload()`
* optionally update `exists`
* optionally merge provided `meta`

---

## **14.2 Dirty-preserving hydration**

If both conditions are true:

* `preserveDirty === true`
* `this.isDirty() === true`

then the method:

1. calculates current dirty keys
2. iterates over incoming raw object entries
3. updates only keys that are **not dirty**
4. also updates `_original` for those non-dirty keys

### **What this means in practice**

Server refreshes can fill in new authoritative data without destroying current unsaved user edits.

### **Example scenario**

Current instance:

```js
{ id: 1, title: "Draft title", slug: "hello" }
```

Original snapshot:

```js
{ id: 1, title: "Published title", slug: "hello" }
```

Incoming server payload:

```js
{ id: 1, title: "Published title", slug: "hello-updated" }
```

Result with dirty preservation:

* `title` stays `"Draft title"` because it is dirty
* `slug` updates to `"hello-updated"` because it is not dirty

That is thoughtful behavior for editorial or form-heavy apps.

---

## **14.3 Canonical replacement hydration**

If dirty preservation does not apply, the method does a full replace:

```js
this._attrs = cloneJsonSafe(obj);
this._original = cloneJsonSafe(obj);
```

This makes the instance fully mirror the new canonical source data.

---

# **15. Dirty Tracking, Commit, and Rollback**

These methods define the local-edit lifecycle.

---

## **15.1 `isDirty()`**

Compares:

* `this.toJSON()`
* `this._original`

It builds the union of keys from both objects and returns `true` if any value differs using strict inequality.

### **Implication**

Dirty tracking is shallow at comparison time. Nested object reference differences matter as values.

This is consistent with the module’s JSON-ish design.

---

## **15.2 `dirtyKeys()`**

Uses the same union-of-keys logic but returns an array of changed key names.

### **Usefulness**

Great for:

* debug output
* selective form state inspection
* UI hints like “changed fields”

---

## **15.3 `commit({ ttlMs } = {})`**

This method is a local cache commit, not a server request.

### **What it does**

1. compute current ID
2. if no ID, return instance unchanged
3. `upsert(this.toJSON(), { ttlMs })`
4. refresh `_original` from `_attrs`
5. set `exists = true`
6. return `this`

### **Important distinction**

`commit()` is **not** `save()`.

* `commit()` writes current JSON into cache
* `save()` sends an HTTP request

This distinction is essential.

---

## **15.4 `rollback()`**

Replaces `_attrs` with a clone of `_original`.

### **Use case**

Discard unsaved local changes cleanly.

### **Result**

The instance remains the same object, but its attribute state resets.

---

# **16. Refresh, Save, and Delete Lifecycles**

These are the record-level remote operations.

---

## **16.1 `refresh(opts = {})`**

### **Flow**

1. compute current route key via `getRouteKey()`
2. call `findByRouteKey(key, { force: true, ...opts })`
3. copy fresh JSON into `_attrs`
4. copy that into `_original`
5. set `exists = true`
6. return `this`

### **Important nuance**

`refresh()` does not replace the instance with another instance. It updates the current object in place.

---

## **16.2 `save(opts = {})`**

This is the full persistence operation.

### **Flow**

1. emit `saving`
2. serialize payload with `toJSON()`
3. compute current route key
4. choose HTTP method:

   * existing record → `PUT` unless overridden
   * new record → `POST` unless overridden
5. choose URL:

   * existing → `showUrl(key)` unless overridden
   * new → `indexUrl()` unless overridden
6. send request
7. `upsert(res)` or `from(...)`
8. copy saved JSON into current instance
9. refresh `_original`
10. set `exists = true`
11. emit `saved`
12. return `this`

### **Why the instance updates itself**

Even though `upsert()` may create or reuse another instance through the identity map, `save()` explicitly updates the current object from the saved result.

That makes the method’s return value predictable: it preserves the caller’s instance reference.

---

## **16.3 `delete(opts = {})`**

### **Flow**

1. if `!this.exists`, return `false`
2. emit `deleting`
3. compute current route key
4. send `DELETE` request
5. remove raw cache entry by primary key
6. forget identity-map entry
7. set `exists = false`
8. emit `deleted`
9. return `true`

### **Key point**

Deletion clears both:

* the raw cache entry
* the live identity-map instance

This prevents stale in-memory reuse after deletion.

---

# **17. Router/Store Param Binding Architecture**

`bindParam(paramName, opts = {})` is the module’s most direct integration point with `Store.js`.

This is where routing ergonomics meet model loading.

---

## **17.1 What it requires**

The store must provide a `param()` function.

If it does not, the method throws:

```js
[Model:<Name>] Store.param(...) is required to bind route params
```

It also throws if `paramName` is empty.

---

## **17.2 What it registers**

The method calls:

```js
store.param(param, async (raw) => this.findByRouteKey(raw, { ttlMs }), { ... })
```

So the store resolver loads models by **route key**, not necessarily by primary key.

---

## **17.3 Important option normalization**

### **`routeParam`**

Resolved from, in order:

* `opts.routeParam`
* `opts.alias`
* `opts.field`
* `this.rk()`

### **`where`**

Passed through directly.

### **`ttlMs`**

Passed through directly.

---

## **17.4 Why `cache: 'none'` is used**

This is one of the smartest parts of the file.

The code comment explains the reason clearly:

* `Store.resolveParam()` would otherwise cache resolved values
* that could cause model instances to be written into store persistence/broadcast layers
* this module does not want that
* so it disables Store-level param caching here
* and lets `Model` own raw-data caching itself

That preserves the raw-data/live-object separation even during router integration.

---

## **17.5 Reverse serialization strategy**

The registered `key(model)` function tries to convert a model-like value back into a route-safe key using this order:

1. `null` / primitive → return as-is
2. `model.toRouteKey()`
3. `model.getRouteKey()`
4. `model[routeParam]`
5. `model[this.rk()]`
6. `model[this.pk()]`
7. `model.id`

This makes `bindParam()` useful not only for incoming route resolution, but also for outgoing route generation.

---

# **18. Export 3 — `ModelQuery`**

`ModelQuery` is intentionally small.

It is not a data mapper, parser, paginator engine, or SQL abstraction.

It is a fluent wrapper around a params object and the model’s `list()` method.

---

## **18.1 Constructor**

```js
new ModelQuery(ModelClass, params = {})
```

Stores:

* `this.Model`
* `this.params`

---

## **18.2 Query methods**

### **`where(key, value)`**

Sets `this.params[String(key)] = value` and returns `this`.

### **`page(n)`**

Sets `this.params.page = n` and returns `this`.

### **`limit(n)`**

Sets `this.params.limit = n` and returns `this`.

These methods mutate the same internal params object.

---

## **18.3 Execution methods**

### **`get(opts = {})`**

Calls:

```js
return this.Model.list(this.params, opts);
```

### **`first(opts = {})`**

Calls `get()`, then returns `rows[0] || null`.

### **Mental model**

`ModelQuery` is just a nicer way to build:

```js
Doc.list({ page: 2, limit: 10, status: "published" })
```

using chained syntax.

### **Example**

```js
const docs = await Doc
  .query()
  .where("status", "published")
  .page(2)
  .limit(20)
  .get();
```

---

# **19. Performance Notes from the Architecture**

Even without a dedicated performance chapter yet, the internal design already reveals several important characteristics.

---

## **19.1 Cheap paths**

These are effectively constant-time for a single key, assuming the underlying cache is map-like:

* `peek(id)`
* `getIdentity(id)`
* `forgetIdentity(id)`
* `cacheKey(id)`
* `routeIndexKey(routeValue)`

---

## **19.2 Linear paths**

These scale with object size or result length:

* `upsert(array)` scales with item count
* `toJSON()` scales with attribute count
* `isDirty()` and `dirtyKeys()` scale with union of current and original keys
* dirty-preserving hydration scales with incoming object keys

---

## **19.3 Request de-duplication win**

Repeated simultaneous `find()` calls for the same model and key avoid duplicate network requests. That is a real hot-path optimization for componentized UIs.

---

## **19.4 Identity subscription trade-off**

Subscribing live instances to cache changes improves coherence, but every attached identity may also hold an active subscription until forgotten or cleared.

That is a sensible trade-off for long-lived records, but it is not free.

---

# **20. Safety Notes from the Architecture**

This chapter is about internal mechanics, but a few safety characteristics are already clear.

---

## **20.1 URL safety**

`showUrl()` encodes the key as a path segment, which prevents obvious path-shape corruption from unescaped identifiers.

---

## **20.2 Query-string safety**

`toQueryString()` uses `URLSearchParams`, which is much safer and more reliable than hand-built query concatenation.

---

## **20.3 Body handling**

The request layer defaults to JSON for plain request bodies, but correctly avoids forcing JSON content type onto `FormData`.

---

## **20.4 Error transparency**

Failed requests throw `HttpError` with status and parsed payload, which is much safer operationally than swallowing failures or returning inconsistent sentinel values.

---

# **21. Summary**

`Model.js` is internally elegant because it keeps each concern in the right place:

* **helpers** normalize cloning, URLs, and query strings
* **`HttpError`** gives transport failures structure
* **static `Model` methods** manage identity, cache, URLs, events, and fetching
* **instance methods** manage current state, dirty tracking, persistence, and rollback
* **`ModelQuery`** provides a minimal fluent query wrapper
* **`bindParam()`** bridges routing without violating the raw-cache/live-instance split

The deepest architectural decisions are these:

### **1. Raw cache is canonical**

Persistence and synchronization stay data-first.

### **2. Live instances are disposable but coherent**

Identity mapping makes them feel stable within a runtime.

### **3. Dirty state is respected**

Hydration can preserve local edits instead of blindly clobbering them.

### **4. Store/router integration is deliberate**

`bindParam()` avoids polluting persistent caches with live objects.

### **5. Extension remains simple**

You can override endpoint logic, cache strategy, and transport without rewriting the whole model lifecycle.

Chapter 3 will move from architecture into the first full **API Reference chapter**, beginning with the complete public surface of `HttpError` and the static side of `Model`.

---

Reply: **“Begin Chapter 3”** to continue.

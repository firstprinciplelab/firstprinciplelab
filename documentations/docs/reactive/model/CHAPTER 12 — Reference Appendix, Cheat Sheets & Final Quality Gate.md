# **RawNode Reactive — `core/Model.js` Documentation**

## **CHAPTER 12 — Reference Appendix, Cheat Sheets & Final Quality Gate**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This appendix is the compact reference layer for `resources/assets/js/reactive/core/Model.js`.

Use it when you need to quickly confirm:

* exported classes
* static configuration defaults
* method signatures
* option objects
* cache key formats
* lifecycle events
* state shapes
* identity-map behavior
* request/response expectations
* Store integration contracts
* known edge cases

This chapter intentionally avoids re-explaining every concept from earlier chapters. Instead, it collects the module’s confirmed behavior into fast lookup tables and snapshots.

`Model.js` exports `HttpError`, `Model`, and `ModelQuery`; `Model` is the endpoint-backed base class with CRUD, raw-data caching, identity mapping, dirty tracking, route-key helpers, proxy-backed attributes, and optional Store param binding. 

---

# **2. Export Reference**

## **2.1 Confirmed Exports**

| Export       | Kind  | Purpose                                                                        |
| ------------ | ----- | ------------------------------------------------------------------------------ |
| `HttpError`  | class | Structured error thrown by the built-in request path for non-OK HTTP responses |
| `Model`      | class | Base class for endpoint-backed frontend records                                |
| `ModelQuery` | class | Fluent query-param helper used by `Model.query()`                              |

---

## **2.2 Import Pattern**

```js
import { Model, HttpError, ModelQuery } from "./Model.js";
```

Most applications import only:

```js
import { Model } from "./Model.js";
```

Use `HttpError` when catching transport failures:

```js
try {
  await Doc.find(1);
} catch (err) {
  if (err instanceof HttpError) {
    console.log(err.status, err.payload);
  }
}
```

---

# **3. Glossary**

| Term                    | Meaning                                                                        |
| ----------------------- | ------------------------------------------------------------------------------ |
| **Model subclass**      | A class extending `Model`, usually defining at least `static endpoint`         |
| **Raw object**          | Plain JSON-like record payload stored in cache                                 |
| **Model instance**      | Live object created from raw data, with methods like `.save()` and `.delete()` |
| **Primary key**         | Canonical record identifier field, configured by `static primaryKey`           |
| **Route key**           | Public URL-facing identifier field, configured by `static routeKeyName`        |
| **Identity map**        | In-memory map that keeps one live instance per primary key                     |
| **Dirty state**         | Whether current serialized attributes differ from `_original`                  |
| **Commit**              | Local cache checkpoint via `.commit()`, not a server save                      |
| **Rollback**            | Restore `_attrs` from `_original`                                              |
| **Upsert**              | Insert/update raw data in cache, then return model instance(s)                 |
| **Route index**         | Cache entry mapping route-key value to primary-key value                       |
| **Fetcher**             | Optional static function replacing built-in `fetch()` request handling         |
| **Hydration**           | Updating or creating a live model instance from raw data                       |
| **Store param binding** | `Model.bindParam()` integration with `Store.param(...)`                        |

---

# **4. Static Configuration Cheat Sheet**

## **4.1 Static Properties**

| Property       |                Default | Meaning                                                |
| -------------- | ---------------------: | ------------------------------------------------------ |
| `type`         |                 `null` | Optional model name override                           |
| `endpoint`     |                   `''` | Collection URL; required for network-backed operations |
| `primaryKey`   |                 `'id'` | Canonical record ID field                              |
| `routeKeyName` |                 `null` | Public route key field; falls back to primary key      |
| `cachePrefix`  |              `'model'` | Namespace prefix for cache entries                     |
| `cacheTtlMs`   |                 `null` | Optional default TTL metadata for record cache writes  |
| `useProxy`     |                 `true` | Enables proxy-backed attribute access                  |
| `store`        | imported default Store | Store provider                                         |
| `cache`        |                 `null` | Explicit cache override                                |
| `fetcher`      |                 `null` | Optional request override                              |

---

## **4.2 Minimal Model**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
}
```

---

## **4.3 Slug-Routed Model**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}
```

---

## **4.4 Explicit App Base Model**

```js
import { Model } from "./Model.js";

class ApiModel extends Model {
  static cachePrefix = "app";
  static cacheTtlMs = 60_000;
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
```

---

# **5. Computed Defaults Reference**

## **5.1 Naming Defaults**

```js
Model.modelName() = static type || class name || "Model"
Model.pk()        = static primaryKey || "id"
Model.rk()        = static routeKeyName || Model.pk()
```

---

## **5.2 Store and Cache Defaults**

```js
Model.getStore() = static store || defaultStore

Model.getCache() =
  static cache ||
  Model.getStore().models ||
  Model.getStore().cache
```

The provided `Store.js` creates a dedicated `models` cache for model data and exposes `param(...)` for param binding. 

---

## **5.3 URL Defaults**

```js
Model.indexUrl() = endpoint with trailing slashes removed

Model.showUrl(key) =
  joinUrl(Model.indexUrl(), encodeURIComponent(String(key ?? "")))
```

---

## **5.4 Instance Existence Default**

```js
instance.exists =
  !!opts.exists ||
  attrs[Model.pk()] != null
```

---

## **5.5 Save Defaults**

```js
if (model.exists) {
  method = opts.method || "PUT";
  url = opts.url || Model.showUrl(model.getRouteKey());
} else {
  method = opts.method || "POST";
  url = opts.url || Model.indexUrl();
}
```

---

## **5.6 Refresh Default**

```js
model.refresh(opts)
```

internally loads:

```js
Model.findByRouteKey(model.getRouteKey(), {
  force: true,
  ...opts
});
```

So callers may override force:

```js
await doc.refresh({ force: false });
```

---

# **6. Cache Key Reference**

## **6.1 Record Cache Key**

```js
Model.cacheKey(id)
```

Format:

```txt
<cachePrefix>:<modelName>:<id>
```

Example:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

Doc.cacheKey(5);
// "model:Doc:5"
```

---

## **6.2 Route Index Cache Key**

```js
Model.routeIndexKey(routeValue)
```

Format:

```txt
<cachePrefix>:<modelName>:route:<routeValue>
```

Example:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

Doc.routeIndexKey("intro");
// "model:Doc:route:intro"
```

---

## **6.3 Cache Entry Shapes**

### **Raw record entry**

```js
cache.set("model:Doc:1", {
  id: 1,
  slug: "intro",
  title: "Intro"
});
```

### **Route-index entry**

```js
cache.set("model:Doc:route:intro", 1);
```

---

## **6.4 Important Cache Rule**

> **Confirmed**
> `Model.js` caches raw JSON-like objects, not `Model` instances. Live instances are created on demand from cached raw objects. 

---

# **7. Identity Map Reference**

## **7.1 Default Identity Configuration**

```js
{
  enabled: true,
  subscribe: true,
  preserveDirty: true
}
```

---

## **7.2 Identity Methods**

| Method                     | Purpose                                      |
| -------------------------- | -------------------------------------------- |
| `Model.identity(true)`     | Enable identity reuse                        |
| `Model.identity(false)`    | Disable identity reuse                       |
| `Model.identity(opts)`     | Configure identity options                   |
| `Model.identityEnabled()`  | Return current enabled state                 |
| `Model.getIdentity(id)`    | Return live instance or `null`               |
| `Model.forgetIdentity(id)` | Remove one live identity and unsubscribe it  |
| `Model.clearIdentityMap()` | Remove all live identities and subscriptions |

---

## **7.3 Identity Options**

| Option          | Default | Meaning                                                       |
| --------------- | ------: | ------------------------------------------------------------- |
| `enabled`       |  `true` | Reuse one live instance per primary key                       |
| `subscribe`     |  `true` | Subscribe live instance to raw cache updates                  |
| `preserveDirty` |  `true` | Do not overwrite dirty local fields during identity hydration |

---

## **7.4 Identity Behavior Snapshot**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const a = Doc.from({ id: 1, title: "A" });
const b = Doc.from({ id: 1, title: "A" });

console.log(a === b); // true by default
```

Disable:

```js
Doc.identity(false);

const a = Doc.from({ id: 1 });
const b = Doc.from({ id: 1 });

console.log(a === b); // false
```

---

# **8. Lifecycle Event Reference**

## **8.1 Confirmed Events**

| Event      | Emitted By       | Arguments           |
| ---------- | ---------------- | ------------------- |
| `hydrated` | `Model.from()`   | `(model, raw)`      |
| `saving`   | `model.save()`   | `(model)`           |
| `saved`    | `model.save()`   | `(model, response)` |
| `deleting` | `model.delete()` | `(model)`           |
| `deleted`  | `model.delete()` | `(model)`           |

---

## **8.2 Event API**

```js
Model.on(event, fn)
Model.off(event, fn)
await Model.emit(event, ...args)
```

---

## **8.3 Event Listener Example**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

function onSaved(doc, response) {
  console.log("Saved:", doc.id(), response);
}

Doc.on("saved", onSaved);

const doc = Doc.make({ title: "Hello" });
await doc.save();

Doc.off("saved", onSaved);
```

---

## **8.4 Event Error Behavior**

If a handler throws, `emit()` catches the error and logs a warning. It does not intentionally abort the lifecycle.

```js
Doc.on("saved", () => {
  throw new Error("Listener failed");
});

await doc.save(); // save lifecycle continues after warning
```

---

## **8.5 Event Isolation Note**

Identity state is explicitly initialized per subclass.

The event registry is a static `_events` map in the shown source. For strict subclass isolation, shadow it:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static _events = new Map();
}
```

---

# **9. Instance State Snapshots**

## **9.1 New Unsaved Instance**

```js
const doc = new Doc({
  title: "Draft"
});
```

State shape:

```js
{
  _attrs: {
    title: "Draft"
  },

  _original: {
    title: "Draft"
  },

  exists: false,

  errors: {},
  meta: {},
  relations: {}
}
```

---

## **9.2 Existing Instance From Primary Key**

```js
const doc = new Doc({
  id: 1,
  title: "Intro"
});
```

State shape:

```js
{
  _attrs: {
    id: 1,
    title: "Intro"
  },

  _original: {
    id: 1,
    title: "Intro"
  },

  exists: true,

  errors: {},
  meta: {},
  relations: {}
}
```

---

## **9.3 Dirty Instance**

```js
const doc = new Doc({
  id: 1,
  title: "Intro"
});

doc.title = "Updated";
```

State concept:

```js
_attrs.title    = "Updated"
_original.title = "Intro"

doc.isDirty()   = true
doc.dirtyKeys() = ["title"]
```

---

## **9.4 Rolled-Back Instance**

```js
doc.rollback();
```

State concept:

```js
_attrs    = clone(_original)
exists    = unchanged
errors    = unchanged
meta      = unchanged
relations = unchanged
```

---

## **9.5 Saved Instance**

After successful `save()`:

```js
await doc.save();
```

State concept:

```js
_attrs    = clone(serverRecord)
_original = clone(serverRecord)
exists    = true
```

---

## **9.6 Deleted Instance**

After successful `delete()`:

```js
await doc.delete();
```

State concept:

```js
exists = false
_attrs = still contains previous attributes
```

Cache effects:

```txt
primary raw record key is deleted
identity-map entry is forgotten
route-index entry is not explicitly deleted
```

---

# **10. Method Signature Index**

## **10.1 `HttpError`**

```js
new HttpError(status, message, payload)
```

---

## **10.2 `Model` Static Methods**

```js
Model.identity(onOrOpts = true)
Model.identityEnabled()
Model.getIdentity(id)
Model.forgetIdentity(id)
Model.clearIdentityMap()

Model.on(event, fn)
Model.off(event, fn)
Model.emit(event, ...args)

Model.modelName()
Model.pk()
Model.rk()

Model.getStore()
Model.getCache()

Model.make(attrs = {})
Model.from(raw, opts = {})

Model.cacheKey(id)
Model.routeIndexKey(routeValue)

Model.upsert(raw, { ttlMs } = {})
Model.peek(id)
Model.select(id)

Model.find(id, opts = {})
Model.findByRouteKey(routeValue, opts = {})
Model.list(params = {}, opts = {})
Model.query(params = {})

Model.indexUrl()
Model.showUrl(key)
Model.request(method, url, opts = {})

Model.bindParam(paramName, opts = {})
```

---

## **10.3 `Model` Instance Methods**

```js
model.get(key, fallback)
model.set(key, value)
model.fill(obj = {})
model.has(key)

model.id()
model.routeKey()
model.getRouteKey()
model.toRouteKey()

model.toJSON()

model.isDirty()
model.dirtyKeys()

model.commit({ ttlMs } = {})
model.rollback()

model.refresh(opts = {})
model.save(opts = {})
model.delete(opts = {})
```

---

## **10.4 `ModelQuery` Methods**

```js
new ModelQuery(ModelClass, params = {})

query.where(key, value)
query.page(n)
query.limit(n)
query.get(opts = {})
query.first(opts = {})
```

---

# **11. Options Object Reference**

## **11.1 `Model.identity(opts)`**

| Option          | Type      | Default | Meaning                                             |
| --------------- | --------- | ------: | --------------------------------------------------- |
| `enabled`       | `boolean` |  `true` | Enable/disable identity map                         |
| `subscribe`     | `boolean` |  `true` | Keep identity instances hydrated from cache changes |
| `preserveDirty` | `boolean` |  `true` | Preserve dirty local fields during hydration        |

---

## **11.2 `Model.upsert(raw, { ttlMs })`**

| Option  | Type     |     Default | Meaning                               |
| ------- | -------- | ----------: | ------------------------------------- |
| `ttlMs` | `number` | `undefined` | Per-call TTL metadata for cache write |

---

## **11.3 `Model.find(id, opts)`**

| Option    | Type          |     Default | Meaning                                |
| --------- | ------------- | ----------: | -------------------------------------- |
| `force`   | `boolean`     |     `false` | Skip cache-first return path           |
| `signal`  | `AbortSignal` | `undefined` | Request cancellation signal            |
| `headers` | `object`      | `undefined` | Extra request headers                  |
| `ttlMs`   | `number`      | `undefined` | TTL metadata for resulting cache write |

---

## **11.4 `Model.findByRouteKey(routeValue, opts)`**

Same option shape as `find()`.

| Option    | Type          |     Default | Meaning                                |
| --------- | ------------- | ----------: | -------------------------------------- |
| `force`   | `boolean`     |     `false` | Ignore route-index cache shortcut      |
| `signal`  | `AbortSignal` | `undefined` | Request cancellation signal            |
| `headers` | `object`      | `undefined` | Extra request headers                  |
| `ttlMs`   | `number`      | `undefined` | TTL metadata for resulting cache write |

---

## **11.5 `Model.list(params, opts)`**

| Option    | Type          |     Default | Meaning                               |
| --------- | ------------- | ----------: | ------------------------------------- |
| `signal`  | `AbortSignal` | `undefined` | Request cancellation signal           |
| `headers` | `object`      | `undefined` | Extra request headers                 |
| `ttlMs`   | `number`      | `undefined` | TTL metadata for each upserted record |

---

## **11.6 `Model.request(method, url, opts)`**

| Option        | Type          |         Default | Meaning                     |
| ------------- | ------------- | --------------: | --------------------------- |
| `body`        | `any`         |     `undefined` | Request body                |
| `headers`     | `object`      |            `{}` | Request headers             |
| `credentials` | `string`      | `'same-origin'` | Fetch credentials mode      |
| `signal`      | `AbortSignal` |     `undefined` | Request cancellation signal |

---

## **11.7 `model.commit({ ttlMs })`**

| Option  | Type     |     Default | Meaning                            |
| ------- | -------- | ----------: | ---------------------------------- |
| `ttlMs` | `number` | `undefined` | TTL metadata for local cache write |

---

## **11.8 `model.refresh(opts)`**

| Option    | Type          |            Default | Meaning                                     |
| --------- | ------------- | -----------------: | ------------------------------------------- |
| `force`   | `boolean`     | effectively `true` | Force remote reload unless caller overrides |
| `signal`  | `AbortSignal` |        `undefined` | Request cancellation signal                 |
| `headers` | `object`      |        `undefined` | Extra request headers                       |
| `ttlMs`   | `number`      |        `undefined` | TTL metadata for cache writes               |

---

## **11.9 `model.save(opts)`**

| Option    | Type          |             Default | Meaning                     |
| --------- | ------------- | ------------------: | --------------------------- |
| `method`  | `string`      | `'PUT'` or `'POST'` | Override HTTP method        |
| `url`     | `string`      |            computed | Override request URL        |
| `headers` | `object`      |         `undefined` | Extra request headers       |
| `signal`  | `AbortSignal` |         `undefined` | Request cancellation signal |

---

## **11.10 `model.delete(opts)`**

| Option    | Type          |     Default | Meaning                     |
| --------- | ------------- | ----------: | --------------------------- |
| `url`     | `string`      |    computed | Override delete URL         |
| `headers` | `object`      | `undefined` | Extra request headers       |
| `signal`  | `AbortSignal` | `undefined` | Request cancellation signal |

---

## **11.11 `Model.bindParam(paramName, opts)`**

| Option       | Type                 |     Default | Meaning                                   |
| ------------ | -------------------- | ----------: | ----------------------------------------- |
| `routeParam` | `string`             |    computed | Route field alias                         |
| `alias`      | `string`             | `undefined` | Alternative route field option            |
| `field`      | `string`             | `undefined` | Alternative route field option            |
| `where`      | `RegExp \| function` | `undefined` | Route value constraint                    |
| `ttlMs`      | `number`             | `undefined` | TTL for model loads through param binding |

Computed route field:

```js
opts.routeParam || opts.alias || opts.field || Model.rk()
```

---

# **12. Request and Response Reference**

## **12.1 Built-In Request Flow**

```text
Model.request(method, url, opts)
        │
        ├─ if static fetcher exists:
        │     return fetcher(method, url, opts)
        │
        └─ else:
              use global fetch()
              serialize body
              parse response
              throw HttpError on !res.ok
              return payload
```

---

## **12.2 Body Serialization**

| Body Type              | Behavior                                                  |
| ---------------------- | --------------------------------------------------------- |
| `null` / `undefined`   | No body serialization                                     |
| `FormData`             | Passed through unchanged                                  |
| `string`               | Sent as-is with JSON content type unless caller overrides |
| object / array / other | JSON-stringified                                          |

---

## **12.3 Response Parsing**

| Content-Type                | Parser       |
| --------------------------- | ------------ |
| includes `application/json` | `res.json()` |
| anything else               | `res.text()` |

Parser failure returns `null`.

---

## **12.4 Error Response**

Non-OK response produces:

```js
throw new HttpError(res.status, message, payload);
```

Where `message` is:

```js
payload.message || res.statusText
```

when payload is an object with `message`.

---

## **12.5 Supported Payload Envelopes**

`_ingestPayload()` recognizes:

```js
{ data: {...} }
{ data: [...] }
{ item: {...} }
{ id: 1, title: "Direct record" }
```

It does not parse pagination metadata.

---

# **13. Query String Reference**

## **13.1 Input**

```js
await Doc.list({
  page: 2,
  tag: ["js", "rawnode"],
  q: "hello world",
  empty: null
});
```

## **13.2 Output Shape**

```txt
/api/docs?page=2&tag=js&tag=rawnode&q=hello+world
```

## **13.3 Rules**

| Value             | Behavior           |
| ----------------- | ------------------ |
| `null`            | skipped            |
| `undefined`       | skipped            |
| array             | repeated query key |
| scalar            | stringified        |
| non-object params | empty query string |

---

# **14. Route-Key Reference**

## **14.1 Primary vs Route Key**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static primaryKey = "id";
  static routeKeyName = "slug";
}
```

```js
const doc = new Doc({
  id: 1,
  slug: "intro"
});

doc.id();          // 1
doc.routeKey();    // "intro"
doc.getRouteKey(); // "intro"
doc.toRouteKey();  // "intro"
```

---

## **14.2 Fallback Behavior**

If route key is missing:

```js
doc.getRouteKey() = doc.routeKey() ?? doc.id()
```

Example:

```js
const doc = new Doc({ id: 1 });

doc.getRouteKey(); // 1
```

---

## **14.3 Existing Record URL Rule**

For existing records:

```js
await doc.save();
await doc.delete();
await doc.refresh();
```

use the route key path through `getRouteKey()`.

---

# **15. Store Integration Reference**

## **15.1 `bindParam()` Flow**

```text
Model.bindParam("doc", { routeParam: "slug" })
          │
          ▼
store.param("doc", loader, options)
          │
          ▼
loader(rawRouteValue)
          │
          ▼
Model.findByRouteKey(rawRouteValue, { ttlMs })
```

---

## **15.2 Why Store Param Cache Is Disabled**

`bindParam()` passes:

```js
cache: "none"
```

This is intentional.

It prevents Store param resolution from caching live model instances. The model layer keeps caching raw objects through `Model.upsert()` instead. The Store module supports param resolvers and reverse serialization helpers such as `param(...)`, `resolveParam(...)`, and `serializeParam(...)`. 

---

## **15.3 Binding Example**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

Doc.bindParam("doc", {
  routeParam: "slug",
  where: /^[a-z0-9-]+$/i,
  ttlMs: 60_000
});
```

---

# **16. Public API Quick Examples**

## **16.1 Create**

```js
const doc = Doc.make({
  title: "New document"
});

await doc.save();
```

---

## **16.2 Read**

```js
const doc = await Doc.find(1);
```

---

## **16.3 Force Refresh**

```js
const doc = await Doc.find(1, {
  force: true
});
```

---

## **16.4 List**

```js
const docs = await Doc.list({
  page: 1,
  limit: 20
});
```

---

## **16.5 Query**

```js
const docs = await Doc
  .query()
  .where("status", "published")
  .page(2)
  .limit(10)
  .get();
```

---

## **16.6 First Result**

```js
const doc = await Doc
  .query({ status: "published" })
  .first();
```

---

## **16.7 Update**

```js
const doc = await Doc.find(1);

doc.title = "Updated title";

await doc.save();
```

---

## **16.8 Patch**

```js
await doc.save({
  method: "PATCH"
});
```

---

## **16.9 Delete**

```js
const ok = await doc.delete();

console.log(ok); // true or false
```

---

## **16.10 Local Commit**

```js
doc.title = "Optimistic title";
doc.commit();
```

---

## **16.11 Rollback**

```js
doc.title = "Temporary edit";
doc.rollback();
```

---

## **16.12 Reactive Cache Selector**

```js
const selectedDoc = Doc.select(1);

const doc = selectedDoc();
console.log(doc?.title);
```

---

# **17. Performance Reference**

## **17.1 Usually Constant-Time Paths**

Assuming a map-like cache:

| Operation              | Cost                              |
| ---------------------- | --------------------------------- |
| `modelName()`          | O(1)                              |
| `pk()` / `rk()`        | O(1)                              |
| `cacheKey(id)`         | O(1)                              |
| `routeIndexKey(value)` | O(1)                              |
| `getIdentity(id)`      | O(1)                              |
| `peek(id)`             | O(1) cache read + materialization |
| cache-hit `find(id)`   | O(1) cache read + materialization |

---

## **17.2 Record-Size Paths**

These scale with top-level record size:

| Operation            | Cost Driver                  |
| -------------------- | ---------------------------- |
| constructor          | attribute copy + clone       |
| `toJSON()`           | top-level attribute count    |
| `isDirty()`          | top-level attribute count    |
| `dirtyKeys()`        | top-level attribute count    |
| `rollback()`         | clone cost                   |
| `commit()`           | serialization + cache write  |
| `_identityHydrate()` | hydration + dirty comparison |

---

## **17.3 List-Size Paths**

These scale with returned row count:

| Operation                         | Cost Driver                              |
| --------------------------------- | ---------------------------------------- |
| `upsert(array)`                   | one upsert per item                      |
| `list()`                          | query string + request + upsert per item |
| `hydrated` listeners during lists | one event per materialized record        |

---

## **17.4 High-Impact Optimization Choices**

| Workload             | Suggested Config                                    |
| -------------------- | --------------------------------------------------- |
| Editable detail page | identity enabled, subscribe enabled, preserve dirty |
| Large read-only list | identity disabled or subscribe disabled             |
| Tests / strict code  | `useProxy = false`                                  |
| Sensitive records    | custom non-persistent cache                         |
| Route-heavy content  | `routeKeyName` + `cacheTtlMs`                       |
| Custom auth          | shared base model with `fetcher`                    |

---

# **18. Security Reference**

## **18.1 Built-In Safety Features**

| Feature               | Safety Behavior                               |
| --------------------- | --------------------------------------------- |
| `showUrl(key)`        | Encodes dynamic key as path segment           |
| `list(params)`        | Uses `URLSearchParams`                        |
| request bodies        | JSON serialization by default                 |
| `FormData`            | Not JSON-stringified                          |
| failed HTTP responses | Structured `HttpError`                        |
| cache                 | raw data, not live instances                  |
| `bindParam()`         | avoids Store-level caching of model instances |

---

## **18.2 Not Provided by This Module**

`Model.js` does not provide:

* server authorization
* server validation
* CSRF token injection
* HTML sanitization
* DOM rendering safety
* schema validation
* mass-assignment protection
* relation authorization
* secret redaction

---

## **18.3 Safe Rendering Rule**

Model values are data.

Render them as text unless explicitly sanitized elsewhere:

```js
titleEl.textContent = doc.title;
```

Avoid:

```js
contentEl.innerHTML = doc.body;
```

unless `doc.body` is trusted or sanitized outside `Model.js`.

---

## **18.4 Sensitive Data Rule**

Because model data may be stored in a persistent/broadcast-capable cache depending on the active Store/cache, do not casually cache secrets.

Avoid ordinary model attributes for:

* access tokens
* refresh tokens
* password hashes
* internal admin notes
* private authorization flags
* sensitive cross-tenant data

---

# **19. Compatibility Reference**

## **19.1 Required Modern JavaScript Features**

| Feature                   | Needed For                  |
| ------------------------- | --------------------------- |
| ES modules                | imports/exports             |
| classes and static fields | exported classes and config |
| `Map` / `Set`             | identity, inflight, events  |
| `Proxy`                   | proxy attribute access      |
| `URLSearchParams`         | list query strings          |
| `fetch`                   | built-in transport          |
| `Promise` / async-await   | async APIs                  |

---

## **19.2 Optional / Guarded APIs**

| API                 | Status                                             |
| ------------------- | -------------------------------------------------- |
| `structuredClone`   | optional; JSON fallback exists                     |
| `FormData`          | optional; guarded check                            |
| `AbortController`   | optional; caller-provided signal only              |
| `cache.subscribe()` | optional unless identity subscriptions are desired |
| `store.param()`     | optional unless using `bindParam()`                |

---

## **19.3 SSR Notes**

SSR-safe operations include:

```js
Doc.from(raw);
Doc.make(attrs);
doc.toJSON();
doc.isDirty();
```

Networked operations need:

* global `fetch`, or
* custom `static fetcher`

Default Store/cache behavior may depend on browser-oriented persistence modules, so SSR deployments should verify the imported Store path.

---

# **20. Troubleshooting Quick Reference**

| Symptom                            | Likely Cause                              | Fix                                       |
| ---------------------------------- | ----------------------------------------- | ----------------------------------------- |
| `indexUrl()` throws                | Missing `endpoint`                        | Set `static endpoint`                     |
| `save()` uses wrong URL            | `routeKeyName` / `getRouteKey()` mismatch | Inspect route key or override `showUrl()` |
| `delete()` returns `false`         | `exists` is false                         | Ensure model is existing                  |
| model dirty immediately            | top-level object/array/Date               | Use flat JSON-like fields                 |
| duplicate live object updates      | identity map enabled                      | Expected; disable identity if needed      |
| `bindParam()` throws               | Store lacks `param()`                     | Use compatible Store                      |
| no `HttpError` from custom fetcher | custom fetcher bypassed built-in request  | Throw `HttpError` manually                |
| `select()` fails                   | cache lacks `select()`                    | Provide compatible cache                  |
| stale route lookup after delete    | route-index entry not deleted             | Use TTL/clear broader cache               |
| save crashes after response        | server returned non-record payload        | Return single-record object/envelope      |

---

# **21. Edge Case Ledger**

## **21.1 `make()` with an ID**

```js
const doc = Doc.make({ id: 1 });

doc.exists; // true
```

Reason:

```js
exists = !!opts.exists || attrs[pk] != null
```

---

## **21.2 `commit()` Without ID**

```js
const doc = Doc.make({ title: "Draft" });

doc.commit(); // no cache write
```

Reason:

```js
if (id == null) return this;
```

---

## **21.3 `delete()` Does Not Wipe Attributes**

```js
await doc.delete();

doc.exists;   // false
doc.toJSON(); // still contains previous values
```

---

## **21.4 `delete()` Does Not Delete Route Index**

Confirmed behavior:

```text
raw record cache key is deleted
identity entry is forgotten
route-index key is not explicitly deleted
```

---

## **21.5 Custom Fetcher Bypasses Built-In Request Handling**

When this exists:

```js
static fetcher = async (method, url, opts) => {}
```

the built-in request path does not:

* JSON serialize automatically
* parse response automatically
* throw `HttpError` automatically
* apply credentials default automatically

---

## **21.6 Proxy Method Return Caveat**

In proxy mode:

```js
const ret = doc.set("title", "Updated");

ret.get("title"); // safe
ret.title;        // may not behave like proxy access
```

Use:

```js
doc.set("title", "Updated");
console.log(doc.title);
```

---

# **22. Recommended Production Base Model**

```js
import { Model, HttpError } from "./Model.js";

export class ApiModel extends Model {
  static cachePrefix = "app";
  static cacheTtlMs = 60_000;

  static fetcher = async function fetcher(method, url, opts = {}) {
    const headers = {
      "Accept": "application/json",
      ...(opts.headers || {})
    };

    let body = opts.body;
    const isForm =
      typeof FormData !== "undefined" &&
      body instanceof FormData;

    if (body != null && !isForm) {
      headers["Content-Type"] =
        headers["Content-Type"] || "application/json";

      body = typeof body === "string"
        ? body
        : JSON.stringify(body);
    }

    const res = await fetch(url, {
      method,
      headers,
      body,
      credentials: opts.credentials || "same-origin",
      signal: opts.signal
    });

    const ct = (res.headers.get("content-type") || "").toLowerCase();

    const payload = ct.includes("application/json")
      ? await res.json().catch(() => null)
      : await res.text().catch(() => null);

    if (!res.ok) {
      throw new HttpError(
        res.status,
        payload && typeof payload === "object" && payload.message
          ? payload.message
          : res.statusText,
        payload
      );
    }

    return payload;
  };
}

ApiModel.identity({
  enabled: true,
  subscribe: true,
  preserveDirty: true
});
```

Then define resources:

```js
export class Doc extends ApiModel {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}
```

---

# **23. Recommended Sensitive Model Pattern**

```js
import { Model } from "./Model.js";

function createMemoryCache() {
  const map = new Map();

  return {
    get(key) {
      return map.get(String(key));
    },

    set(key, value) {
      map.set(String(key), value);
      return value;
    },

    del(key) {
      return map.delete(String(key));
    },

    has(key) {
      return map.has(String(key));
    },

    select(key) {
      return () => map.get(String(key));
    },

    subscribe() {
      return () => {};
    },

    clear() {
      map.clear();
    }
  };
}

export class SensitiveModel extends Model {
  static cache = createMemoryCache();
  static useProxy = false;
}

SensitiveModel.identity({
  enabled: true,
  subscribe: false,
  preserveDirty: false
});
```

---

# **24. Recommended Testing Pattern**

```js
import { Model } from "./Model.js";

function createTestCache() {
  const map = new Map();

  return {
    get: (key) => map.get(String(key)),
    set: (key, value) => {
      map.set(String(key), value);
      return value;
    },
    del: (key) => map.delete(String(key)),
    has: (key) => map.has(String(key)),
    select: (key) => () => map.get(String(key)),
    subscribe: () => () => {},
    clear: () => map.clear()
  };
}

class TestDoc extends Model {
  static endpoint = "/api/docs";
  static cache = createTestCache();
  static useProxy = false;

  static fetcher = async (method, url, opts = {}) => {
    if (method === "GET" && url === "/api/docs/1") {
      return { id: 1, title: "Test Doc" };
    }

    if (method === "PUT") {
      return { ...opts.body, id: 1 };
    }

    if (method === "POST") {
      return { ...opts.body, id: 2 };
    }

    if (method === "DELETE") {
      return null;
    }

    return null;
  };
}

const doc = await TestDoc.find(1);

console.assert(doc.get("title") === "Test Doc");

doc.set("title", "Updated");
await doc.save();

console.assert(doc.get("title") === "Updated");

TestDoc.clearIdentityMap();
TestDoc.getCache().clear();
```

---

# **25. Final Documentation Quality Gate**

The generated documentation for `Rawnode Reactive Model` includes the required production-grade sections:

| Requirement                              | Status                                                       |
| ---------------------------------------- | ------------------------------------------------------------ |
| Prominent title/header                   | ✅ Included                                                   |
| Chaptered Markdown style                 | ✅ Included                                                   |
| Table of contents                        | ✅ Included in Chapter 1                                      |
| One-paragraph module summary             | ✅ Included in Chapter 1                                      |
| When to use / not use                    | ✅ Included                                                   |
| Mental model with ASCII diagram          | ✅ Included                                                   |
| Quick start                              | ✅ Included                                                   |
| Exhaustive API reference                 | ✅ Included across Chapters 3–4 and appendix                  |
| API surface tables                       | ✅ Included                                                   |
| Options tables                           | ✅ Included                                                   |
| Configuration deep dive                  | ✅ Included                                                   |
| At least 8 recipes                       | ✅ Included; Chapter 6 contains 12 recipes                    |
| Performance section                      | ✅ Included                                                   |
| Debugging / troubleshooting matrix       | ✅ Included                                                   |
| Security and safety notes                | ✅ Included                                                   |
| Compatibility section                    | ✅ Included                                                   |
| FAQ with at least 8 questions            | ✅ Included; Chapter 11 contains many more than 8             |
| Reference appendix                       | ✅ Included in this chapter                                   |
| Event names appendix                     | ✅ Included                                                   |
| Lifecycle/state snapshots                | ✅ Included                                                   |
| No invented APIs                         | ✅ Maintained from provided source                            |
| External dependencies marked by behavior | ✅ Store/cache/fetch/router integration boundaries documented |
| Copy/paste-ready examples                | ✅ Included throughout                                        |

---

# **26. Final Summary**

`resources/assets/js/reactive/core/Model.js` is a compact but powerful model layer for RawNode Reactive.

Its defining traits are:

* endpoint-backed CRUD
* raw-object cache storage
* identity-map live instance reuse
* dirty tracking with commit/rollback
* route-key-aware model identity
* proxy-backed attribute ergonomics
* custom fetcher support
* class-level lifecycle events
* Store param binding without persisting model instances

The most important rule remains:

```txt
Cache raw data.
Use live instances.
Keep identity optional.
Treat route keys intentionally.
Serialize carefully.
```

A strong production model usually looks like this:

```js
class Doc extends ApiModel {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}
```

and then:

```js
const doc = await Doc.findByRouteKey("intro");

doc.title = "Updated";

if (doc.isDirty()) {
  await doc.save();
}
```

That is the core developer experience `Model.js` exists to provide: simple enough for small widgets, structured enough for full frontend MVC, and disciplined enough for long-lived RawNode Reactive applications.

---

Reply: **“Begin Chapter 13”** to continue with an optional consolidated publishing pass.

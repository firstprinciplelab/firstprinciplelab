# **RawNode Reactive — `core/Model.js` Documentation**

## **CHAPTER 19 — Condensed Quick-Reference Card**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter is a compact, production-ready quick-reference card for `resources/assets/js/reactive/core/Model.js`.

Use it when you already understand the module and need fast answers for:

* imports
* subclass setup
* CRUD methods
* cache behavior
* identity map behavior
* dirty tracking
* route keys
* Store param binding
* options
* events
* gotchas
* testing
* security
* troubleshooting

`Model.js` exports `HttpError`, `Model`, and `ModelQuery`; the module is designed for ActiveRecord-ish frontend CRUD, store-backed raw-object caching, in-flight `find()` de-duplication, dirty tracking, route-key helpers, proxy-backed attributes, identity mapping, and optional Store param binding. 

---

# **2. One-Screen Mental Model**

```txt
API / fetcher
    │
    ▼
Model.request()
    │
    ▼
_ingestPayload()
    │
    ▼
Model.upsert(raw)
    │
    ├── cache raw record
    ├── cache routeKey → id index
    └── return Model.from(raw)
             │
             ▼
       identity map, optional
             │
             ▼
       live model instance
             │
             ├── get / set / fill
             ├── isDirty / dirtyKeys
             ├── commit / rollback
             ├── refresh
             ├── save
             └── delete
```

> **Core rule**
> Cache raw JSON-like data. Work with live model instances. Do not store live `Model` instances in the cache. 

---

# **3. Import Card**

```js
import { Model, HttpError, ModelQuery } from "./Model.js";
```

Most application files only need:

```js
import { Model } from "./Model.js";
```

Use `HttpError` when catching failed requests:

```js
try {
  await Doc.find(1);
} catch (err) {
  if (err instanceof HttpError) {
    console.log(err.status);
    console.log(err.payload);
  }
}
```

---

# **4. Minimal Model Card**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
}
```

That gives you:

```js
const doc = await Doc.find(1);

doc.title = "Updated";

if (doc.isDirty()) {
  await doc.save();
}
```

---

# **5. Slug-Routed Model Card**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}
```

Use:

```js
const doc = await Doc.findByRouteKey("intro-to-rawnode");

console.log(doc.toRouteKey());
```

Existing `save()`, `refresh()`, and `delete()` use `getRouteKey()` for item URL generation.

---

# **6. Static Configuration Card**

| Static Property |       Default | Meaning                                                |
| --------------- | ------------: | ------------------------------------------------------ |
| `type`          |        `null` | Optional model name override                           |
| `endpoint`      |          `''` | Collection endpoint; required for networked operations |
| `primaryKey`    |        `'id'` | Canonical primary key field                            |
| `routeKeyName`  |        `null` | Public route key field; falls back to primary key      |
| `cachePrefix`   |     `'model'` | Cache namespace prefix                                 |
| `cacheTtlMs`    |        `null` | Optional TTL metadata for cache writes                 |
| `useProxy`      |        `true` | Enables `doc.title` style attribute access             |
| `store`         | default Store | Store provider                                         |
| `cache`         |        `null` | Direct cache override                                  |
| `fetcher`       |        `null` | Custom request function                                |

---

# **7. Computed Defaults Card**

```js
modelName = type || className || "Model";
pk        = primaryKey || "id";
rk        = routeKeyName || pk;

store     = static store || defaultStore;
cache     = static cache || store.models || store.cache;
```

The provided Store exposes a dedicated `models` cache and model-like param transforms through `store.param(...)`, `resolveParam(...)`, and `serializeParam(...)`. 

---

# **8. Cache Key Card**

```js
Doc.cacheKey(1);
// "model:Doc:1"
```

```js
Doc.routeIndexKey("intro");
// "model:Doc:route:intro"
```

With custom names:

```js
class Doc extends Model {
  static type = "Document";
  static cachePrefix = "app";
}

Doc.cacheKey(1);
// "app:Document:1"
```

---

# **9. CRUD Card**

| Task                    | Code                                                                 |
| ----------------------- | -------------------------------------------------------------------- |
| Create unsaved instance | `const doc = Doc.make({ title: "New" });`                            |
| Save new instance       | `await doc.save();`                                                  |
| Find by primary key     | `const doc = await Doc.find(1);`                                     |
| Force reload            | `const doc = await Doc.find(1, { force: true });`                    |
| Find by route key       | `const doc = await Doc.findByRouteKey("intro");`                     |
| List                    | `const docs = await Doc.list({ page: 1 });`                          |
| Query                   | `const docs = await Doc.query().where("status", "published").get();` |
| Refresh current         | `await doc.refresh();`                                               |
| Update                  | `doc.title = "Updated"; await doc.save();`                           |
| Delete                  | `const ok = await doc.delete();`                                     |

---

# **10. Static API Card**

| Static API                         | Purpose                                           |
| ---------------------------------- | ------------------------------------------------- |
| `make(attrs)`                      | Create an instance                                |
| `from(raw, opts)`                  | Convert raw data to an instance                   |
| `upsert(raw, opts)`                | Cache raw data and return instance(s)             |
| `peek(id)`                         | Cache-only read                                   |
| `select(id)`                       | Cache selector returning model instance or `null` |
| `find(id, opts)`                   | Cache-first single-record load                    |
| `findByRouteKey(routeValue, opts)` | Route-key-aware load                              |
| `list(params, opts)`               | Collection load                                   |
| `query(params)`                    | Create `ModelQuery`                               |
| `indexUrl()`                       | Collection URL                                    |
| `showUrl(key)`                     | Item URL                                          |
| `request(method, url, opts)`       | Transport helper                                  |
| `identity(opts)`                   | Configure identity map                            |
| `getIdentity(id)`                  | Read live identity instance                       |
| `forgetIdentity(id)`               | Remove one identity                               |
| `clearIdentityMap()`               | Remove all identities                             |
| `bindParam(paramName, opts)`       | Register Store param resolver                     |
| `on(event, fn)`                    | Register lifecycle listener                       |
| `off(event, fn)`                   | Remove lifecycle listener                         |
| `emit(event, ...args)`             | Emit lifecycle event                              |

---

# **11. Instance API Card**

| Instance API         | Purpose                                |
| -------------------- | -------------------------------------- |
| `get(key, fallback)` | Read attribute                         |
| `set(key, value)`    | Write attribute                        |
| `fill(obj)`          | Shallow-assign attributes              |
| `has(key)`           | Check attribute presence               |
| `id()`               | Read primary key value                 |
| `routeKey()`         | Read route key value                   |
| `getRouteKey()`      | Route key, falling back to primary key |
| `toRouteKey()`       | Alias of `getRouteKey()`               |
| `toJSON()`           | Serialize `_attrs`                     |
| `isDirty()`          | Check changed state                    |
| `dirtyKeys()`        | List changed top-level keys            |
| `commit(opts)`       | Local cache checkpoint                 |
| `rollback()`         | Restore `_attrs` from `_original`      |
| `refresh(opts)`      | Reload current record                  |
| `save(opts)`         | Create/update remotely                 |
| `delete(opts)`       | Delete remotely                        |

---

# **12. Options Card**

## **12.1 `find()` / `findByRouteKey()`**

```js
await Doc.find(1, {
  force: true,
  signal,
  headers: {},
  ttlMs: 60_000
});
```

| Option    | Meaning                      |
| --------- | ---------------------------- |
| `force`   | Skip cache-first shortcut    |
| `signal`  | Abort signal                 |
| `headers` | Extra request headers        |
| `ttlMs`   | TTL metadata for cache write |

---

## **12.2 `list()`**

```js
await Doc.list(
  { page: 1, tag: ["js", "rawnode"] },
  { headers: {}, signal, ttlMs: 60_000 }
);
```

Arrays become repeated query keys.

---

## **12.3 `save()`**

```js
await doc.save({
  method: "PATCH",
  url: "/api/docs/1/title",
  headers: {},
  signal
});
```

Defaults:

```js
new model      → POST indexUrl()
existing model → PUT showUrl(getRouteKey())
```

---

## **12.4 `delete()`**

```js
await doc.delete({
  url: "/api/docs/1/archive",
  headers: {},
  signal
});
```

---

## **12.5 `refresh()`**

```js
await doc.refresh({
  force: false,
  headers: {},
  signal,
  ttlMs: 60_000
});
```

Default behavior is effectively:

```js
force: true
```

but caller options can override it.

---

## **12.6 `identity()`**

```js
Doc.identity({
  enabled: true,
  subscribe: true,
  preserveDirty: true
});
```

| Option          | Default | Meaning                                            |
| --------------- | ------: | -------------------------------------------------- |
| `enabled`       |  `true` | Reuse one live instance per primary key            |
| `subscribe`     |  `true` | Hydrate identities when cache changes              |
| `preserveDirty` |  `true` | Do not clobber dirty local fields during hydration |

---

## **12.7 `bindParam()`**

```js
Doc.bindParam("doc", {
  routeParam: "slug",
  where: /^[a-z0-9-]+$/i,
  ttlMs: 60_000
});
```

| Option       | Meaning                                   |
| ------------ | ----------------------------------------- |
| `routeParam` | Route field alias                         |
| `alias`      | Alternative route field option            |
| `field`      | Alternative route field option            |
| `where`      | Constraint for raw route value            |
| `ttlMs`      | TTL for model loads through param binding |

---

# **13. Identity Map Card**

Default:

```js
{
  enabled: true,
  subscribe: true,
  preserveDirty: true
}
```

Reuse example:

```js
const a = Doc.from({ id: 1, title: "A" });
const b = Doc.from({ id: 1, title: "A" });

console.log(a === b); // true by default
```

Disable:

```js
Doc.identity(false);
```

Read identity:

```js
const live = Doc.getIdentity(1);
```

Clear one:

```js
Doc.forgetIdentity(1);
```

Clear all:

```js
Doc.clearIdentityMap();
```

---

# **14. Dirty Tracking Card**

```js
const doc = await Doc.find(1);

doc.title = "Draft title";

doc.isDirty();   // true
doc.dirtyKeys(); // ["title"]

doc.rollback();

doc.isDirty();   // false
```

Commit locally:

```js
doc.title = "Optimistic title";
doc.commit();
```

Save remotely:

```js
await doc.save();
```

> **Important**
> `commit()` is local cache persistence. `save()` is remote persistence.

---

# **15. Proxy Access Card**

Default:

```js
static useProxy = true;
```

So:

```js
doc.title = "Updated";
console.log(doc.slug);
```

is equivalent to attribute access through `_attrs`.

Disable proxy mode:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static useProxy = false;
}

doc.set("title", "Updated");
doc.get("title");
```

> **Gotcha**
> In proxy mode, methods returning `this` return the underlying model target, not necessarily the outer Proxy wrapper. Prefer using the original variable after method calls.

```js
doc.set("title", "Updated");
console.log(doc.title);
```

---

# **16. Route Key Card**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static primaryKey = "id";
  static routeKeyName = "slug";
}
```

```js
doc.id();          // primary key
doc.routeKey();    // route key
doc.getRouteKey(); // route key ?? primary key
doc.toRouteKey();  // same as getRouteKey()
```

Custom item URL:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";

  static showUrl(key) {
    return `/api/docs/by-slug/${encodeURIComponent(String(key ?? ""))}`;
  }
}
```

---

# **17. Store Param Binding Card**

```js
import { store } from "./Store.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

Doc.bindParam("doc", {
  routeParam: "slug",
  where: /^[a-z0-9-]+$/i,
  ttlMs: 60_000
});

const doc = await store.resolveParam("doc", "intro-to-rawnode");

const routeValue = store.serializeParam("slug", doc);
```

`bindParam()` intentionally prevents Store-level caching of live model instances; model caching remains raw-data-based through `Model.upsert()`. 

---

# **18. Event Card**

## **18.1 Confirmed Events**

| Event      | Emitted By       | Arguments           |
| ---------- | ---------------- | ------------------- |
| `hydrated` | `Model.from()`   | `(model, raw)`      |
| `saving`   | `model.save()`   | `(model)`           |
| `saved`    | `model.save()`   | `(model, response)` |
| `deleting` | `model.delete()` | `(model)`           |
| `deleted`  | `model.delete()` | `(model)`           |

## **18.2 Usage**

```js
function onSaved(doc, response) {
  console.log("Saved:", doc.id(), response);
}

Doc.on("saved", onSaved);

await doc.save();

Doc.off("saved", onSaved);
```

Subclass event isolation:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static _events = new Map();
}
```

---

# **19. Request Card**

Built-in request path:

```txt
request(method, url, opts)
    ├── if fetcher exists → fetcher(method, url, opts)
    └── else global fetch()
          ├── JSON body handling
          ├── FormData passthrough
          ├── same-origin credentials
          ├── JSON/text response parsing
          └── HttpError on non-OK
```

Custom fetcher:

```js
class ApiModel extends Model {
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
```

---

# **20. `ModelQuery` Card**

```js
const docs = await Doc
  .query()
  .where("status", "published")
  .page(2)
  .limit(20)
  .get();
```

First row:

```js
const doc = await Doc
  .query({ status: "draft" })
  .first();
```

`ModelQuery` only builds params for `Model.list()`. It is not a full ORM query builder.

---

# **21. Response Shape Card**

## **21.1 Good single-record responses**

```json
{
  "data": {
    "id": 1,
    "title": "Saved"
  }
}
```

```json
{
  "item": {
    "id": 1,
    "title": "Saved"
  }
}
```

```json
{
  "id": 1,
  "title": "Saved"
}
```

## **21.2 Good list responses**

```json
{
  "data": [
    { "id": 1 },
    { "id": 2 }
  ]
}
```

```json
[
  { "id": 1 },
  { "id": 2 }
]
```

## **21.3 Risky for `save()`**

```json
[
  { "id": 1, "title": "Saved" }
]
```

`save()` expects a single-record-compatible payload.

---

# **22. Performance Card**

| Workload             | Recommended Setting                                                  |
| -------------------- | -------------------------------------------------------------------- |
| Editable detail page | `identity({ enabled: true, subscribe: true, preserveDirty: true })`  |
| Read-heavy dashboard | `identity({ enabled: true, subscribe: true, preserveDirty: false })` |
| Large read-only list | `identity(false)` or `subscribe: false`                              |
| Tests / strict code  | `useProxy = false`                                                   |
| Sensitive data       | custom volatile `cache`                                              |
| Slug routes          | `routeKeyName = "slug"` + `bindParam()`                              |
| Frequent writes      | debounce outside the model                                           |

Hot paths:

* large `list()` responses
* repeated `select()` reads in one render pass
* heavy `hydrated` listeners
* large payload `save()` / `refresh()`
* dirty checks on large records

---

# **23. Security Card**

Built-in safety:

| Feature          | Behavior                                  |
| ---------------- | ----------------------------------------- |
| `showUrl(key)`   | Encodes dynamic key as path segment       |
| `list(params)`   | Uses `URLSearchParams`                    |
| request bodies   | JSON by default, `FormData` passthrough   |
| failed responses | Structured `HttpError`                    |
| cache            | Raw data, not model instances             |
| `bindParam()`    | Avoids Store-caching live model instances |

Not provided:

* server authorization
* server validation
* CSRF injection
* HTML sanitization
* DOM rendering safety
* mass-assignment protection
* sensitive field redaction

Safe rendering:

```js
titleEl.textContent = doc.get("title", "");
```

Avoid:

```js
contentEl.innerHTML = doc.get("body_html", "");
```

unless sanitized elsewhere.

---

# **24. Testing Card**

```js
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
  static _events = new Map();

  static fetcher = async (method, url, opts = {}) => {
    if (method === "GET" && url === "/api/docs/1") {
      return { id: 1, title: "Test Doc" };
    }

    if (method === "PUT") {
      return { ...opts.body, id: 1 };
    }

    return null;
  };
}
```

Cleanup:

```js
TestDoc.clearIdentityMap();
TestDoc.getCache().clear?.();
TestDoc._events = new Map();
```

---

# **25. Debug Card**

Inspect class config:

```js
console.log(Doc.modelName());
console.log(Doc.endpoint);
console.log(Doc.pk());
console.log(Doc.rk());
console.log(Doc.identityEnabled());
```

Inspect instance:

```js
console.log(doc.exists);
console.log(doc.id());
console.log(doc.getRouteKey());
console.log(doc.toJSON());
console.log(doc.isDirty());
console.log(doc.dirtyKeys());
```

Inspect cache:

```js
const cache = Doc.getCache();

console.log(cache.get(Doc.cacheKey(doc.id())));
console.log(cache.get(Doc.routeIndexKey(doc.getRouteKey())));
```

Inspect identity:

```js
console.log(Doc.getIdentity(doc.id()));
```

---

# **26. Troubleshooting Card**

| Symptom                         | Likely Cause                              | Fix                                             |
| ------------------------------- | ----------------------------------------- | ----------------------------------------------- |
| `indexUrl()` throws             | Missing `endpoint`                        | Define `static endpoint`                        |
| `save()` uses wrong URL         | Wrong route key / changed slug            | Inspect `getRouteKey()` or override `showUrl()` |
| `delete()` returns `false`      | `exists` is false                         | Ensure model is persisted/existing              |
| Model dirty immediately         | Top-level object/array/Date               | Use flat JSON-like fields                       |
| `find()` always fetches         | `force: true` or cache miss               | Remove force or inspect cache                   |
| `list()` repeats requests       | No list de-dupe                           | Cache higher up or avoid duplicate calls        |
| No `HttpError`                  | Custom fetcher bypassed built-in behavior | Throw `HttpError` manually                      |
| `bindParam()` throws            | Store lacks `param()`                     | Use compatible Store                            |
| Stale route lookup after delete | Route-index entry remains                 | Use TTL or clear broader cache                  |
| Save crashes after response     | Server returned non-record payload        | Return single record/envelope                   |

---

# **27. Gotcha Card**

## **27.1 `make()` with ID becomes existing**

```js
const doc = Doc.make({ id: 1 });

console.log(doc.exists); // true
```

## **27.2 `commit()` without ID does nothing**

```js
const doc = Doc.make({ title: "Draft" });

doc.commit(); // no cache write
```

## **27.3 `delete()` does not wipe attributes**

```js
await doc.delete();

doc.exists;   // false
doc.toJSON(); // previous attrs remain
```

## **27.4 `delete()` does not clear route index**

Primary raw record is removed. Route-key index entry is not explicitly deleted.

## **27.5 Dirty tracking is shallow**

Top-level arrays, objects, and `Date` values can be surprising.

## **27.6 Custom fetcher bypasses built-in request behavior**

Preserve JSON handling, `FormData`, credentials, `signal`, parsing, and `HttpError` behavior yourself.

---

# **28. Common Patterns Card**

## **28.1 Shared base**

```js
class ApiModel extends Model {
  static cachePrefix = "app";
  static cacheTtlMs = 60_000;
}
```

## **28.2 Editable model**

```js
Doc.identity({
  enabled: true,
  subscribe: true,
  preserveDirty: true
});
```

## **28.3 Server-authoritative model**

```js
PermissionState.identity({
  enabled: true,
  subscribe: true,
  preserveDirty: false
});
```

## **28.4 Disposable log model**

```js
class AuditLog extends Model {
  static endpoint = "/api/audit-logs";
  static useProxy = false;
}

AuditLog.identity(false);
```

## **28.5 Sensitive model**

```js
class SessionInfo extends Model {
  static endpoint = "/api/session";
  static cache = createMemoryCache();
  static useProxy = false;
}
```

---

# **29. Production Base Model Card**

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

Resource:

```js
export class Doc extends ApiModel {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}
```

---

# **30. Golden Rules Card**

1. **Define one model subclass per resource.**
2. **Set `endpoint` first.**
3. **Keep cache entries raw.**
4. **Use `save()` for remote persistence.**
5. **Use `commit()` only for local cache checkpoints.**
6. **Use `routeKeyName` only when the backend supports route-key item URLs.**
7. **Override `showUrl()` for custom item URLs.**
8. **Keep edit-heavy top-level fields flat and JSON-like.**
9. **Use `toJSON()` for payload extraction.**
10. **Avoid caching secrets in persistent model caches.**
11. **Clear identity maps on logout/session switch.**
12. **Preserve `HttpError` behavior in custom fetchers.**

---

# **31. Printable Summary**

```txt
Model.js = endpoint-backed frontend record base class

Exports:
  HttpError
  Model
  ModelQuery

Configure:
  endpoint
  primaryKey
  routeKeyName
  cachePrefix
  cacheTtlMs
  useProxy
  store/cache/fetcher

Load:
  find
  findByRouteKey
  list
  query

Cache:
  upsert
  peek
  select
  cacheKey
  routeIndexKey

Instance:
  get / set / fill / has
  id / routeKey / getRouteKey / toRouteKey
  toJSON
  isDirty / dirtyKeys
  commit / rollback
  refresh / save / delete

Identity:
  identity
  getIdentity
  forgetIdentity
  clearIdentityMap

Events:
  hydrated
  saving
  saved
  deleting
  deleted

Rule:
  Cache raw data.
  Use live instances.
  Keep route identity intentional.
```

---

# **32. Summary**

This quick-reference card condenses the full `Model.js` documentation into a practical field guide.

The module’s operating model is stable and simple:

```txt
Raw payloads go into cache.
Live model instances come out.
Identity keeps live records coherent.
Dirty tracking protects local edits.
Route keys make models URL-friendly.
Store binding connects route params without caching instances.
```

Keep this card close when building RawNode Reactive frontend MVC resources.

---

Reply: **“Begin Chapter 20”** to continue with an optional final one-page printable PDF-style reference.

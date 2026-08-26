# **RawNode Reactive — `core/Model.js` Documentation**

## **CHAPTER 20 — One-Page Printable PDF-Style Reference**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose**

This chapter is a **printable, one-page-style reference sheet** for `resources/assets/js/reactive/core/Model.js`.

It is designed for quick use during implementation, review, debugging, and onboarding. It condenses the full documentation into the smallest practical production reference while preserving the module’s most important source-truth rules:

> **Core Rule**
> `Model.js` caches **raw JSON-like objects**, not live `Model` instances. Live instances are created on demand from cached raw objects. 

`Model.js` exports `HttpError`, `Model`, and `ModelQuery`, and provides endpoint-backed CRUD, Store-backed model caching, in-flight `find()` de-duplication, dirty tracking, commit/rollback, route-key helpers, proxy-backed attributes, identity mapping, lifecycle events, and optional Store param binding. 

---

# **2. Printable Reference Sheet**

```txt
────────────────────────────────────────────────────────────
RAWNODE REACTIVE MODEL
resources/assets/js/reactive/core/Model.js
────────────────────────────────────────────────────────────

EXPORTS
  HttpError
  Model
  ModelQuery

CORE IDEA
  Cache raw JSON-like data.
  Create live Model instances on demand.
  Reuse live instances through the identity map when enabled.

MINIMAL MODEL
  class Doc extends Model {
    static endpoint = "/api/docs";
  }

SLUG MODEL
  class Doc extends Model {
    static endpoint = "/api/docs";
    static routeKeyName = "slug";
  }

DEFAULT STATIC CONFIG
  type         = null
  endpoint     = ""
  primaryKey   = "id"
  routeKeyName = null
  cachePrefix  = "model"
  cacheTtlMs   = null
  useProxy     = true
  store        = defaultStore
  cache        = null
  fetcher      = null

COMPUTED DEFAULTS
  modelName() = type || className || "Model"
  pk()        = primaryKey || "id"
  rk()        = routeKeyName || pk()
  getCache()  = cache || store.models || store.cache

CACHE KEYS
  cacheKey(id)
    model:Doc:1

  routeIndexKey(routeValue)
    model:Doc:route:intro

CRUD
  const doc = Doc.make({ title: "New" });
  await doc.save();              // POST /api/docs

  const doc = await Doc.find(1);  // cache-first GET /api/docs/1

  doc.title = "Updated";
  await doc.save();              // PUT /api/docs/1

  await doc.refresh();           // force reload current record

  await doc.delete();            // DELETE /api/docs/1

LIST / QUERY
  await Doc.list({ page: 1, limit: 20 });

  await Doc
    .query()
    .where("status", "published")
    .page(2)
    .limit(20)
    .get();

ROUTE KEYS
  doc.id()          // primary key
  doc.routeKey()    // configured route key
  doc.getRouteKey() // routeKey() ?? id()
  doc.toRouteKey()  // alias of getRouteKey()

IDENTITY MAP DEFAULT
  {
    enabled: true,
    subscribe: true,
    preserveDirty: true
  }

IDENTITY API
  Doc.identity(false);
  Doc.identity({ enabled: true, subscribe: false });
  Doc.getIdentity(id);
  Doc.forgetIdentity(id);
  Doc.clearIdentityMap();

DIRTY TRACKING
  doc.isDirty();
  doc.dirtyKeys();
  doc.rollback();

  doc.commit(); // local cache checkpoint only
  doc.save();   // remote persistence

INSTANCE ATTRIBUTES
  doc.title          // proxy read
  doc.title = "New"  // proxy write

  doc.get("title");
  doc.set("title", "New");
  doc.fill({ title: "New" });
  doc.has("title");

SERIALIZATION
  doc.toJSON();

SAVE DEFAULTS
  exists=false → POST indexUrl()
  exists=true  → PUT showUrl(getRouteKey())

OVERRIDES
  await doc.save({ method: "PATCH" });
  await doc.save({ url: "/custom/url" });
  await doc.delete({ url: "/custom/delete" });

REQUEST OPTIONS
  headers
  signal
  ttlMs
  force

CUSTOM FETCHER
  static fetcher = async (method, url, opts) => payload;

EVENTS
  hydrated(model, raw)
  saving(model)
  saved(model, response)
  deleting(model)
  deleted(model)

STORE PARAM BINDING
  Doc.bindParam("doc", {
    routeParam: "slug",
    where: /^[a-z0-9-]+$/i,
    ttlMs: 60000
  });

COMMON GOTCHAS
  commit() is not save().
  Dirty tracking is shallow.
  delete() does not wipe attributes.
  delete() does not explicitly clear route-index entries.
  custom fetcher bypasses built-in request behavior.
  save() expects a single-record response.
  proxy method returns may not behave like proxy property reads.
────────────────────────────────────────────────────────────
```

---

# **3. Minimal Copy/Paste Model**

```js
import { Model } from "./Model.js";

export class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}
```

Usage:

```js
const doc = await Doc.findByRouteKey("intro-to-rawnode");

doc.title = "Updated title";

if (doc.isDirty()) {
  await doc.save();
}
```

---

# **4. Production Base Model**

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

Resource subclass:

```js
export class Doc extends ApiModel {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}
```

---

# **5. Options Mini-Table**

| API                           | Common Options                                   |
| ----------------------------- | ------------------------------------------------ |
| `find(id, opts)`              | `force`, `signal`, `headers`, `ttlMs`            |
| `findByRouteKey(value, opts)` | `force`, `signal`, `headers`, `ttlMs`            |
| `list(params, opts)`          | `signal`, `headers`, `ttlMs`                     |
| `request(method, url, opts)`  | `body`, `headers`, `credentials`, `signal`       |
| `save(opts)`                  | `method`, `url`, `headers`, `signal`             |
| `delete(opts)`                | `url`, `headers`, `signal`                       |
| `refresh(opts)`               | `force`, `signal`, `headers`, `ttlMs`            |
| `commit(opts)`                | `ttlMs`                                          |
| `identity(opts)`              | `enabled`, `subscribe`, `preserveDirty`          |
| `bindParam(paramName, opts)`  | `routeParam`, `alias`, `field`, `where`, `ttlMs` |

---

# **6. Store Integration Mini-Reference**

The default Store provides a dedicated `models` cache and model-like param transforms through `store.param(...)`, `resolveParam(...)`, and `serializeParam(...)`. 

```js
import { store } from "./Store.js";

Doc.bindParam("doc", {
  routeParam: "slug",
  where: /^[a-z0-9-]+$/i,
  ttlMs: 60_000
});

const doc = await store.resolveParam("doc", "intro-to-rawnode");

const slug = store.serializeParam("slug", doc);
```

> **Important**
> `Model.bindParam()` intentionally avoids Store-level caching of live model instances. Model caching remains raw-object-based through `Model.upsert()`. 

---

# **7. Debugging Mini-Reference**

```js
function inspectModel(ModelClass, id, routeValue = id) {
  const cache = ModelClass.getCache();
  const identity = ModelClass.getIdentity(id);

  return {
    modelName: ModelClass.modelName(),
    pk: ModelClass.pk(),
    rk: ModelClass.rk(),
    endpoint: ModelClass.endpoint,

    cacheKey: ModelClass.cacheKey(id),
    raw: cache?.get?.(ModelClass.cacheKey(id)),

    routeIndexKey: ModelClass.routeIndexKey(routeValue),
    routeIndex: cache?.get?.(ModelClass.routeIndexKey(routeValue)),

    identity,
    identityJson: identity?.toJSON?.() || null,
    dirty: identity?.isDirty?.() || false,
    dirtyKeys: identity?.dirtyKeys?.() || []
  };
}
```

Use it like this:

```js
console.log(inspectModel(Doc, 1, "intro-to-rawnode"));
```

---

# **8. Troubleshooting Mini-Table**

| Symptom                         | Likely Cause                              | Fix                          |
| ------------------------------- | ----------------------------------------- | ---------------------------- |
| `indexUrl()` throws             | Missing `endpoint`                        | Define `static endpoint`     |
| `save()` uses wrong URL         | Wrong route key or changed slug           | Inspect `getRouteKey()`      |
| `delete()` returns `false`      | `exists` is false                         | Ensure model is persisted    |
| Dirty immediately               | Top-level object/array/Date               | Use flat JSON-like fields    |
| No `HttpError`                  | Custom fetcher bypassed built-in behavior | Throw `HttpError` manually   |
| Route lookup stale after delete | Route-index entry remains                 | Use TTL or clear cache       |
| `bindParam()` throws            | Store lacks `param()`                     | Use compatible Store         |
| Save crashes after response     | Response is not a single record           | Return single-record payload |

---

# **9. Security Mini-Reference**

## **Safe defaults**

* Item URL keys are encoded.
* Query strings use `URLSearchParams`.
* Built-in request path JSON-serializes non-`FormData` bodies.
* Failed built-in requests throw `HttpError`.
* Model cache entries are raw data, not instances.
* `bindParam()` avoids Store-caching live model instances.

## **Not provided**

`Model.js` does **not** provide:

* server authorization
* server validation
* CSRF token injection
* HTML sanitization
* DOM rendering safety
* mass-assignment protection
* secret redaction

## **Safe rendering**

```js
titleEl.textContent = doc.get("title", "");
```

Avoid:

```js
contentEl.innerHTML = doc.get("body_html", "");
```

unless that HTML is trusted or sanitized elsewhere.

---

# **10. Final Golden Rules**

```txt
1. Define one subclass per resource.
2. Set endpoint first.
3. Keep cache entries raw.
4. Use find() for cache-first loading.
5. Use save() for remote persistence.
6. Use commit() only for local cache checkpoints.
7. Use routeKeyName only when the backend supports route-key URLs.
8. Override showUrl() for custom item URLs.
9. Keep edit-heavy fields flat and JSON-like.
10. Use toJSON() for payload extraction.
11. Avoid caching secrets in persistent model caches.
12. Clear identity maps on logout/session switch.
13. Preserve HttpError behavior in custom fetchers.
```

---

# **11. Summary**

This one-page-style reference captures the complete operational loop of `Model.js`:

```txt
Define a resource model.
Load raw data.
Cache raw data.
Work with a live instance.
Track local edits.
Persist intentionally.
Keep route keys predictable.
Debug through cache + identity.
```

The shortest correct production usage remains:

```js
class Doc extends ApiModel {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const doc = await Doc.findByRouteKey("intro");

doc.title = "Updated";

if (doc.isDirty()) {
  await doc.save();
}
```

That is the practical heart of RawNode Reactive Model.

---

Reply: **“Begin Chapter 21”** to continue with an optional final documentation index and navigation page.

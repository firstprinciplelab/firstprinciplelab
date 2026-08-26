# **RawNode Reactive — `core/Model.js` Documentation**

## **CHAPTER 14 — Single-File Assembled Markdown Draft**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Purpose of This Chapter**

This chapter provides a **single-file publishing draft** for the `Rawnode Reactive Model` documentation.

It is designed as a clean, repository-ready `Model.md` entry point that can be used as:

```txt
docs/reactive/core/Model.md
```

or:

```txt
docs/reactive/core/model/index.md
```

This draft does **not** repeat every full chapter word-for-word. Instead, it assembles the production documentation into one polished canonical page with:

* module summary
* table of contents
* mental model
* quick start
* API summary
* configuration reference
* recipes index
* performance notes
* debugging notes
* security notes
* compatibility notes
* FAQ summary
* appendix links / chapter map

It is intended to sit at the front of the complete chapter set.

---

# **2. Assembled `Model.md` Draft**

````md
# RawNode Reactive Model

`resources/assets/js/reactive/core/Model.js`

`Model.js` is RawNode Reactive’s endpoint-backed frontend model base class. It provides ActiveRecord-ish CRUD, Store-backed raw-object caching, identity-map reuse, dirty tracking, commit/rollback workflows, route-key helpers, proxy-backed attribute access, structured HTTP errors, lifecycle events, and optional Store param binding. The module exports `HttpError`, `Model`, and `ModelQuery`. :contentReference[oaicite:0]{index=0}

> Golden Rule  
> `Model.js` stores raw JSON-like objects in cache. It does **not** store live `Model` instances in the cache. Live instances are created on demand from raw cached objects. :contentReference[oaicite:1]{index=1}

---

## Table of Contents

1. [Overview](#overview)
2. [When to Use It](#when-to-use-it)
3. [Mental Model](#mental-model)
4. [Quick Start](#quick-start)
5. [Core API Summary](#core-api-summary)
6. [Configuration](#configuration)
7. [Identity Map](#identity-map)
8. [Caching](#caching)
9. [Fetching and Persistence](#fetching-and-persistence)
10. [Dirty Tracking](#dirty-tracking)
11. [Route Keys](#route-keys)
12. [Store Param Binding](#store-param-binding)
13. [Recipes](#recipes)
14. [Performance](#performance)
15. [Debugging](#debugging)
16. [Security](#security)
17. [Compatibility](#compatibility)
18. [FAQ](#faq)
19. [Chapter Map](#chapter-map)

---

## Overview

`Model.js` is the data-record backbone for RawNode Reactive’s frontend MVC layer.

It is useful when your frontend needs a structured object around endpoint-backed records:

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = await Doc.find(1);

doc.title = "Updated";

if (doc.isDirty()) {
  await doc.save();
}
````

The module is intentionally compact. It does not try to be a full ORM. It gives you a stable frontend record abstraction for:

* loading records
* listing records
* saving records
* deleting records
* refreshing records
* caching raw payloads
* reusing live instances
* tracking unsaved edits
* serializing route keys
* binding Store params

---

## When to Use It

Use `Model.js` when:

* your data comes from HTTP endpoints
* records have a primary key such as `id` or `uuid`
* records should be cached as raw data
* your UI wants rich instances with methods
* multiple screens may reference the same record
* route params should resolve to model instances
* you want dirty tracking and rollback for edit forms

Avoid it when:

* the state is purely local UI state
* you need a full relational ORM
* your payloads are deeply nested object graphs
* your data lifecycle is too custom for endpoint-style CRUD
* you need automatic schema validation or relation loading

---

## Mental Model

`Model.js` separates **durable raw data** from **live working objects**.

```text
Server / API / custom fetcher
            │
            ▼
      Model.request()
            │
            ▼
     _ingestPayload()
            │
            ▼
        upsert(raw)
       /           \
      ▼             ▼
 raw cache       routeKey → id index
      │
      ▼
   Model.from(raw)
      │
      ▼
 identity map, if enabled
      │
      ▼
 live Model instance
      │
      ├── get / set / fill
      ├── isDirty / dirtyKeys
      ├── commit / rollback
      ├── refresh
      ├── save
      └── delete
```

The cache is data-first.

The instance is behavior-first.

That design keeps persistence and cross-tab sync friendly while still giving application code a rich record object.

---

## Quick Start

### Minimal model

```js
import { Model } from "./Model.js";

class Post extends Model {
  static endpoint = "/api/posts";
}

const post = await Post.find(1);

console.log(post.title);

post.title = "Updated title";

await post.save();
```

Expected behavior:

* `Post.find(1)` checks the cache first
* a cache miss sends `GET /api/posts/1`
* the response is stored as raw JSON-like data
* a live `Post` instance is returned
* `post.title` works through proxy-backed attribute access
* `save()` sends `PUT /api/posts/1` for an existing record

---

### Slug-routed model

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const doc = await Doc.findByRouteKey("intro-to-rawnode");

console.log(doc.toRouteKey()); // "intro-to-rawnode"
```

With `routeKeyName = "slug"`:

* `routeKey()` reads `slug`
* `getRouteKey()` prefers `slug`, then falls back to `id`
* `findByRouteKey()` supports slug-style lookup
* existing `save()`, `refresh()`, and `delete()` use the route key for item URLs

---

## Core API Summary

### Exports

| Export       | Type  | Purpose                                                                   |
| ------------ | ----- | ------------------------------------------------------------------------- |
| `HttpError`  | class | Structured error thrown for non-OK responses in the built-in request path |
| `Model`      | class | Base class for endpoint-backed frontend records                           |
| `ModelQuery` | class | Fluent query-param wrapper over `Model.list()`                            |

---

### Main static APIs

| API                                      | Purpose                                                  |
| ---------------------------------------- | -------------------------------------------------------- |
| `Model.make(attrs)`                      | Create a new instance                                    |
| `Model.from(raw, opts)`                  | Convert raw data into a model instance                   |
| `Model.upsert(raw, opts)`                | Store raw data in cache and return instance(s)           |
| `Model.peek(id)`                         | Synchronously read a cached record                       |
| `Model.select(id)`                       | Return a selector that yields a model instance or `null` |
| `Model.find(id, opts)`                   | Cache-first single-record loader                         |
| `Model.findByRouteKey(routeValue, opts)` | Route-key-aware loader                                   |
| `Model.list(params, opts)`               | Collection loader                                        |
| `Model.query(params)`                    | Create a `ModelQuery`                                    |
| `Model.request(method, url, opts)`       | Low-level transport helper                               |
| `Model.identity(opts)`                   | Configure identity-map behavior                          |
| `Model.bindParam(paramName, opts)`       | Register Store param binding                             |

---

### Main instance APIs

| API                  | Purpose                                                  |
| -------------------- | -------------------------------------------------------- |
| `get(key, fallback)` | Read an attribute                                        |
| `set(key, value)`    | Write an attribute                                       |
| `fill(obj)`          | Shallow-assign attributes                                |
| `has(key)`           | Check attribute presence                                 |
| `id()`               | Read primary key                                         |
| `routeKey()`         | Read route key                                           |
| `getRouteKey()`      | Read route key, falling back to primary key              |
| `toRouteKey()`       | Alias of `getRouteKey()`                                 |
| `toJSON()`           | Serialize `_attrs`                                       |
| `isDirty()`          | Check whether current attributes differ from `_original` |
| `dirtyKeys()`        | List changed top-level keys                              |
| `commit(opts)`       | Write current state into cache and reset dirty baseline  |
| `rollback()`         | Restore attributes from `_original`                      |
| `refresh(opts)`      | Reload current record                                    |
| `save(opts)`         | Create or update remotely                                |
| `delete(opts)`       | Delete remotely                                          |

---

## Configuration

Most configuration is static and belongs on the subclass.

```js
class Doc extends Model {
  static type = "Document";
  static endpoint = "/api/docs";
  static primaryKey = "id";
  static routeKeyName = "slug";
  static cachePrefix = "model";
  static cacheTtlMs = 60_000;
  static useProxy = true;
}
```

### Static properties

| Property       |       Default | Meaning                                                |
| -------------- | ------------: | ------------------------------------------------------ |
| `type`         |        `null` | Optional model name override                           |
| `endpoint`     |          `''` | Collection endpoint; required for networked operations |
| `primaryKey`   |        `'id'` | Canonical record key                                   |
| `routeKeyName` |        `null` | Route key field; falls back to primary key             |
| `cachePrefix`  |     `'model'` | Cache namespace prefix                                 |
| `cacheTtlMs`   |        `null` | Optional TTL metadata for record cache writes          |
| `useProxy`     |        `true` | Enables property-style attribute access                |
| `store`        | default Store | Store provider                                         |
| `cache`        |        `null` | Explicit cache override                                |
| `fetcher`      |        `null` | Custom request function                                |

---

### Computed defaults

```js
modelName = type || className || "Model";
pk        = primaryKey || "id";
rk        = routeKeyName || pk;
store     = static store || defaultStore;
cache     = static cache || store.models || store.cache;
```

The provided `Store.js` creates a dedicated `models` cache and includes Store param support through `param(...)`. 

---

## Identity Map

The identity map keeps one live object instance per primary key.

Default identity configuration:

```js
{
  enabled: true,
  subscribe: true,
  preserveDirty: true
}
```

### Example

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}

const a = Doc.from({ id: 1, title: "Intro" });
const b = Doc.from({ id: 1, title: "Intro" });

console.log(a === b); // true by default
```

### Disable identity

```js
Doc.identity(false);
```

### Tune identity

```js
Doc.identity({
  enabled: true,
  subscribe: false,
  preserveDirty: true
});
```

Use identity for:

* editable detail pages
* shared records
* model instances used across multiple views

Disable or reduce identity for:

* logs
* reporting rows
* disposable snapshots
* high-volume read-only lists

---

## Caching

`Model.js` writes raw records into the active cache.

```js
Doc.upsert({
  id: 1,
  slug: "intro",
  title: "Intro"
});
```

Default cache key:

```txt
model:Doc:1
```

Route index key:

```txt
model:Doc:route:intro
```

### Cache key helpers

```js
Doc.cacheKey(1);
// "model:Doc:1"

Doc.routeIndexKey("intro");
// "model:Doc:route:intro"
```

### Important cache behavior

`upsert()`:

* unwraps `{ data: ... }` and `{ item: ... }`
* requires a primary key to cache a record
* writes raw data
* writes route-key mapping when available
* returns model instance(s)

`peek()`:

```js
const doc = Doc.peek(1);
```

reads only local cache.

`find()`:

```js
const doc = await Doc.find(1);
```

checks cache first, then network.

---

## Fetching and Persistence

### `find(id, opts)`

```js
const doc = await Doc.find(1, {
  force: true,
  headers: {
    "Accept": "application/json"
  },
  ttlMs: 60_000
});
```

Options:

| Option    |     Default | Meaning                      |
| --------- | ----------: | ---------------------------- |
| `force`   |     `false` | Skip cache-first shortcut    |
| `signal`  | `undefined` | Abort signal                 |
| `headers` | `undefined` | Extra request headers        |
| `ttlMs`   | `undefined` | TTL metadata for cache write |

`find()` de-duplicates simultaneous in-flight loads for the same model name and key.

---

### `list(params, opts)`

```js
const docs = await Doc.list({
  page: 1,
  tag: ["js", "rawnode"]
});
```

Arrays become repeated query keys.

```txt
/api/docs?page=1&tag=js&tag=rawnode
```

`list()` caches returned records when they include primary keys.

---

### `save(opts)`

```js
const doc = Doc.make({
  title: "New document"
});

await doc.save(); // POST /api/docs
```

Existing records use `PUT` by default:

```js
const doc = await Doc.find(1);

doc.title = "Updated";

await doc.save(); // PUT /api/docs/1
```

Override method or URL:

```js
await doc.save({
  method: "PATCH",
  url: "/api/docs/1/title"
});
```

---

### `delete(opts)`

```js
const ok = await doc.delete();
```

Returns:

* `false` if `exists` is false before the request
* `true` after successful remote deletion

On success, `delete()`:

* sends `DELETE`
* removes the primary raw record cache key
* forgets the identity-map entry
* sets `exists = false`

> Note
> `delete()` does not explicitly remove the route-key index entry.

---

## Dirty Tracking

A model tracks local edits by comparing:

```js
toJSON()
```

against:

```js
_original
```

### Example

```js
const doc = await Doc.find(1);

doc.title = "Draft title";

console.log(doc.isDirty());   // true
console.log(doc.dirtyKeys()); // ["title"]

doc.rollback();

console.log(doc.isDirty());   // false
```

### `commit()` vs `save()`

```txt
commit() = local cache checkpoint
save()   = remote persistence
```

```js
doc.title = "Optimistic title";

doc.commit(); // local only

await doc.save(); // remote
```

> Warning
> Dirty tracking is shallow and strict. Top-level arrays, objects, and `Date` values can produce surprising dirty state. Prefer flat JSON-like top-level attributes for edit-heavy models.

---

## Route Keys

Route keys make models URL-friendly.

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static primaryKey = "id";
  static routeKeyName = "slug";
}

const doc = new Doc({
  id: 1,
  slug: "intro"
});

doc.id();          // 1
doc.routeKey();    // "intro"
doc.getRouteKey(); // "intro"
doc.toRouteKey();  // "intro"
```

If route key is missing:

```js
doc.getRouteKey(); // falls back to id()
```

### Custom item URLs

If your backend does not use `/api/docs/:slug`, override `showUrl()`:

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

## Store Param Binding

`bindParam()` integrates models with Store param resolution.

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

console.log(store.serializeParam("slug", doc));
// "intro-to-rawnode"
```

`bindParam()` intentionally disables Store-level caching of resolved model instances. It passes `cache: "none"` to `Store.param(...)` so the model layer continues to cache raw objects only.

---

## Recipes

### 1. Minimal CRUD

```js
class Post extends Model {
  static endpoint = "/api/posts";
}

const post = Post.make({ title: "Hello" });

await post.save();

post.title = "Updated";

await post.save();

await post.delete();
```

---

### 2. Slug-routed docs

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const doc = await Doc.findByRouteKey("intro");
```

---

### 3. Editable form with rollback

```js
const profile = await Profile.find(1);

profile.name = "New name";

if (profile.isDirty()) {
  profile.rollback();
}
```

---

### 4. Optimistic local cache update

```js
const doc = await Doc.find(1);

doc.title = "Optimistic title";
doc.commit();

await doc.save();
```

---

### 5. Abortable refresh

```js
const controller = new AbortController();

await doc.refresh({
  signal: controller.signal
});
```

---

### 6. Reactive cache selector

```js
const selectedDoc = Doc.select(1);

const doc = selectedDoc();

console.log(doc?.title);
```

---

### 7. Shared base model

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
```

---

### 8. Sensitive model with volatile cache

```js
function createMemoryCache() {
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

class SensitiveSession extends Model {
  static endpoint = "/api/session";
  static cache = createMemoryCache();
  static useProxy = false;
}

SensitiveSession.identity({
  enabled: true,
  subscribe: false,
  preserveDirty: false
});
```

---

## Performance

`Model.js` is generally fast for small and medium record objects.

The most important performance characteristics are:

| Path                   | Cost Driver                                     |
| ---------------------- | ----------------------------------------------- |
| `peek(id)`             | cache read + materialization                    |
| cache-hit `find(id)`   | cache read + materialization                    |
| network `find(id)`     | request + response + cache write                |
| `list(params)`         | request + per-record upsert/materialization     |
| `toJSON()`             | top-level attribute count                       |
| `isDirty()`            | top-level attribute count                       |
| `dirtyKeys()`          | top-level attribute count                       |
| identity subscriptions | one subscription per live identity when enabled |
| lifecycle events       | listener count and handler cost                 |

Optimization guidance:

* paginate large lists
* keep `hydrated` listeners lightweight
* read `Model.select(id)` once per render/effect
* disable identity for high-volume read-only models
* use `subscribe: false` when live cache hydration is unnecessary
* keep top-level attributes flat and JSON-like
* clear identity maps after large workspace/session transitions

---

## Debugging

Useful inspection helpers:

```js
function debugModel(ModelClass, idOrRouteValue) {
  const cache = ModelClass.getCache();

  console.log("modelName:", ModelClass.modelName());
  console.log("pk:", ModelClass.pk());
  console.log("rk:", ModelClass.rk());

  console.log("record:", cache.get(ModelClass.cacheKey(idOrRouteValue)));
  console.log("routeIndex:", cache.get(ModelClass.routeIndexKey(idOrRouteValue)));
  console.log("identity:", ModelClass.getIdentity(idOrRouteValue));
}
```

Inspect an instance:

```js
console.log("exists:", doc.exists);
console.log("id:", doc.id());
console.log("routeKey:", doc.getRouteKey());
console.log("json:", doc.toJSON());
console.log("dirty:", doc.isDirty());
console.log("dirtyKeys:", doc.dirtyKeys());
```

Common fixes:

| Symptom                            | Likely Cause                                      | Fix                                               |
| ---------------------------------- | ------------------------------------------------- | ------------------------------------------------- |
| `indexUrl()` throws                | missing `endpoint`                                | define `static endpoint`                          |
| `save()` uses wrong URL            | route key mismatch                                | inspect `getRouteKey()` or override `showUrl()`   |
| model dirty immediately            | top-level object/array/Date                       | use flatter JSON-like fields                      |
| `delete()` returns false           | `exists` is false                                 | ensure the instance represents an existing record |
| no `HttpError` from custom fetcher | custom fetcher bypassed built-in request behavior | throw `HttpError` manually                        |
| route lookup stale after delete    | route-index entry remains                         | use TTL or broader cache invalidation             |

---

## Security

`Model.js` provides several data-layer safety features:

* `showUrl(key)` encodes dynamic path segments
* `list(params)` uses `URLSearchParams`
* built-in `request()` JSON-serializes non-`FormData` bodies
* `HttpError` preserves structured response failures
* cache entries are raw objects, not live instances
* `bindParam()` avoids Store-level caching of model instances

It does **not** provide:

* server authorization
* server validation
* CSRF token injection
* HTML sanitization
* DOM rendering safety
* mass-assignment protection
* secret redaction

### Safe rendering

```js
titleEl.textContent = doc.title;
```

Avoid:

```js
contentEl.innerHTML = doc.body;
```

unless that HTML is deliberately trusted or sanitized outside `Model.js`.

### Sensitive data

Because the active model cache may persist or broadcast raw model records depending on the Store/cache configuration, avoid ordinary model attributes for:

* access tokens
* refresh tokens
* password hashes
* internal admin notes
* private authorization flags
* highly sensitive personal data

---

## Compatibility

`Model.js` targets modern JavaScript environments.

Expected modern features:

* ES modules
* classes and static fields
* `Map`
* `Set`
* `Proxy`, unless `useProxy = false`
* `URLSearchParams`
* `fetch`, unless custom `fetcher` is provided
* promises / async-await

Optional or guarded APIs:

| API                 | Status                                     |
| ------------------- | ------------------------------------------ |
| `structuredClone`   | optional; JSON fallback exists             |
| `FormData`          | optional; guarded                          |
| `AbortController`   | optional; used when caller passes `signal` |
| cache `subscribe()` | required only for identity auto-hydration  |
| Store `param()`     | required only for `bindParam()`            |

SSR-compatible operations include:

```js
Doc.from(raw);
Doc.make(attrs);
doc.toJSON();
doc.isDirty();
```

Network operations need global `fetch` or a custom `static fetcher`.

---

## FAQ

### Is `Model.js` a full ORM?

No. It is an endpoint-backed frontend model base class, not a relational ORM.

---

### Does the cache store model instances?

No. It stores raw JSON-like data.

---

### Is identity mapping enabled by default?

Yes.

```js
{
  enabled: true,
  subscribe: true,
  preserveDirty: true
}
```

---

### What is the difference between `commit()` and `save()`?

```txt
commit() = local cache checkpoint
save()   = remote persistence
```

---

### Why is my model dirty immediately?

Usually because top-level arrays, objects, or `Date` values are being compared by strict shallow comparison.

---

### Can I use `PATCH`?

Yes.

```js
await doc.save({ method: "PATCH" });
```

---

### Can I use custom auth or CSRF headers?

Yes, either per call:

```js
await doc.save({
  headers: {
    "X-CSRF-Token": token
  }
});
```

or through a shared `fetcher`.

---

### Does `delete()` clear attributes?

No. It sets `exists = false`, removes the primary raw cache entry, and forgets identity state. It does not wipe `_attrs`.

---

### Does `find()` de-duplicate requests?

Yes, for same model name and same ID/key while a `find()` request is already in flight.

---

### Does `list()` de-duplicate requests?

No. `list()` does not implement the same in-flight de-duplication as `find()`.

---

## Chapter Map

For the complete documentation set, publish the full chapters in this order:

| Chapter | Title                                                            |
| ------- | ---------------------------------------------------------------- |
| 1       | Introduction & Core Philosophy                                   |
| 2       | Internal Architecture & Data Lifecycle                           |
| 3       | API Reference: `HttpError` & `Model` Static API                  |
| 4       | API Reference: Instance API, State, Dirty Tracking & Persistence |
| 5       | Configuration & Options Deep Dive                                |
| 6       | Recipes & Real-World Patterns                                    |
| 7       | Performance Characteristics & Optimization Guide                 |
| 8       | Debugging & Troubleshooting                                      |
| 9       | Security & Safety Notes                                          |
| 10      | Compatibility, Runtime Environments & Integration Boundaries     |
| 11      | FAQ                                                              |
| 12      | Reference Appendix, Cheat Sheets & Final Quality Gate            |
| 13      | Consolidated Publishing Pass & Documentation Assembly Guide      |
| 14      | Single-File Assembled Markdown Draft                             |

---

## Final Golden Rules

1. Cache raw data, not model instances.
2. Use identity mapping for shared live records.
3. Keep edit-heavy model attributes flat and JSON-like.
4. Use `routeKeyName` only when the backend supports that route value.
5. Use `toJSON()` for payload extraction.
6. Use `save()` for remote persistence.
7. Use `commit()` only for local cache checkpoints.
8. Use a custom `fetcher` carefully.
9. Avoid caching sensitive fields in persistent model caches.
10. Clear identity maps on logout or session switch.

---

## Canonical Example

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

const doc = await Doc.findByRouteKey("intro-to-rawnode");

doc.title = "Updated title";

if (doc.isDirty()) {
  await doc.save();
}
```

This is the core developer experience `Model.js` exists to provide: endpoint-backed records that feel natural in frontend code, while keeping cache storage raw, serializable, and integration-friendly.

````

---

# **3. Publishing Notes for the Single-File Draft**

The assembled draft above is designed to be the **front page** of the model documentation.

It is best used together with the full chapter set:

```txt
Model.md                      → assembled overview / canonical entry
model/01-introduction.md      → full chapter
model/02-architecture.md      → full chapter
model/03-api-static.md        → full chapter
model/04-api-instance.md      → full chapter
...
````

This gives readers two paths:

### **Fast path**

Read the single-file `Model.md`.

### **Deep path**

Open the full chapter set for exhaustive reference.

---

# **4. Recommended File Placement**

Use one of these layouts.

## **Option A — Single page plus chapter folder**

```txt
docs/
└── reactive/
    └── core/
        ├── Model.md
        └── model/
            ├── 01-introduction-core-philosophy.md
            ├── 02-internal-architecture-data-lifecycle.md
            ├── 03-api-static.md
            ├── 04-api-instance.md
            ├── 05-configuration-options.md
            ├── 06-recipes.md
            ├── 07-performance.md
            ├── 08-debugging-troubleshooting.md
            ├── 09-security-safety.md
            ├── 10-compatibility.md
            ├── 11-faq.md
            ├── 12-reference-appendix.md
            ├── 13-publishing-pass.md
            └── 14-single-file-draft.md
```

## **Option B — One canonical module page only**

```txt
docs/
└── reactive/
    └── core/
        └── Model.md
```

Use Option A for official docs.

Use Option B for a smaller GitHub package.

---

# **5. Documentation Build Metadata**

Recommended frontmatter for the single-file page:

```yaml
---
title: RawNode Reactive Model
module: Rawnode Reactive Model
path: resources/assets/js/reactive/core/Model.js
category: Core
status: production
exports:
  - HttpError
  - Model
  - ModelQuery
summary: Endpoint-backed frontend model base class with CRUD, raw-object caching, identity-map reuse, dirty tracking, route-key helpers, proxy-backed attributes, lifecycle events, and Store param binding.
---
```

---

# **6. Final Summary**

Chapter 14 provides the **assembled single-file entry point** for the RawNode Reactive `Model.js` documentation.

It preserves the central source-truth claims:

* `Model.js` exports `HttpError`, `Model`, and `ModelQuery`
* `Model` provides endpoint-backed CRUD and cache-backed record behavior
* the cache stores raw JSON-like objects, not model instances
* identity mapping is in-memory and enabled by default
* dirty tracking is shallow and top-level
* `routeKeyName` controls public route identity
* `bindParam()` integrates with the provided Store param system without Store-caching live model instances
* custom fetchers are powerful but must preserve desired transport behavior

This chapter can be published as the main `Model.md` landing page, with Chapters 1–13 available as the exhaustive reference set.

---

Reply: **“Begin Chapter 15”** to continue with an optional release-note and changelog page.

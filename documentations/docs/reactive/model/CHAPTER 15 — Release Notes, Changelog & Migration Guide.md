# **RawNode Reactive — `core/Model.js` Documentation**

## **CHAPTER 15 — Release Notes, Changelog & Migration Guide**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter provides a publish-ready **release-note and changelog page** for the `Rawnode Reactive Model` documentation set.

It is designed for teams that want to include `Model.js` in:

* official framework release notes
* internal upgrade guides
* GitHub changelogs
* docs-site “What changed?” pages
* migration guides for older frontend data layers
* onboarding notes for teams adopting RawNode Reactive MVC

The content below is based on the current provided source snapshot for:

```txt
resources/assets/js/reactive/core/Model.js
```

The module exports `HttpError`, `Model`, and `ModelQuery`, and its source describes the model base as ActiveRecord-ish CRUD with store-backed raw-object caching, in-flight `find()` de-duplication, dirty tracking, route-key helpers, proxy-backed attribute access, optional `Store.param()` binding, and identity-map support. 

---

# **2. Release Profile**

## **2.1 Module**

```txt
Rawnode Reactive Model
```

## **2.2 Source Path**

```txt
resources/assets/js/reactive/core/Model.js
```

## **2.3 Public Exports**

```js
export class HttpError extends Error {}
export class Model {}
export class ModelQuery {}
```

## **2.4 Integration Dependency**

`Model.js` imports the default Store from:

```txt
resources/assets/js/reactive/core/Store.js
```

The provided Store includes a dedicated `models` cache and model-like param transforms through `store.param(...)`, which are the key Store surfaces used by `Model.getCache()` and `Model.bindParam()`. 

---

# **3. Release Summary**

`Model.js` introduces a production-ready frontend model base for RawNode Reactive applications.

It gives RawNode Reactive a structured data-record layer with:

* endpoint-backed CRUD
* cache-first record loading
* raw JSON-like cache storage
* in-memory identity mapping
* dirty tracking
* local commit and rollback
* route-key serialization
* proxy-backed attribute access
* lifecycle events
* optional Store param binding
* custom transport override support
* fluent query helper support

The central design choice is:

> **Cache raw data. Create live instances on demand.**

This keeps persistence and cache synchronization data-safe while still giving application code rich model instances with methods such as:

```js
await doc.save();
await doc.delete();
await doc.refresh();

doc.isDirty();
doc.rollback();
doc.toRouteKey();
```

---

# **4. Headline Features**

## **4.1 ActiveRecord-ish CRUD**

`Model` provides a frontend record lifecycle:

```js
const doc = await Doc.find(1);

doc.title = "Updated";

await doc.save();

await doc.delete();
```

Confirmed remote operations include:

| Operation         | API                                      |
| ----------------- | ---------------------------------------- |
| Find one          | `Model.find(id, opts)`                   |
| Find by route key | `Model.findByRouteKey(routeValue, opts)` |
| List records      | `Model.list(params, opts)`               |
| Create/update     | `model.save(opts)`                       |
| Delete            | `model.delete(opts)`                     |
| Refresh           | `model.refresh(opts)`                    |

---

## **4.2 Store-backed raw-object caching**

`Model.upsert()` stores raw payload objects in the active cache, not live instances.

This supports:

* persistence
* cross-tab sync
* plain snapshot serialization
* cache inspection
* raw data hydration

The active cache resolves through:

```js
static cache || static store.models || static store.cache
```

---

## **4.3 Identity map**

Identity mapping keeps one live object instance per primary key.

Default identity configuration:

```js
{
  enabled: true,
  subscribe: true,
  preserveDirty: true
}
```

This means repeated materialization of the same primary key can reuse the same live instance:

```js
const a = Doc.from({ id: 1, title: "Intro" });
const b = Doc.from({ id: 1, title: "Intro" });

console.log(a === b); // true by default
```

---

## **4.4 Dirty tracking with commit and rollback**

Each instance tracks:

```js
_attrs     // current working state
_original  // baseline state
```

Then exposes:

```js
doc.isDirty();
doc.dirtyKeys();
doc.commit();
doc.rollback();
```

This makes edit forms and optimistic local workflows straightforward.

---

## **4.5 Route-key ergonomics**

Models can distinguish between:

* primary key: canonical internal identity
* route key: public URL identity

Example:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static primaryKey = "id";
  static routeKeyName = "slug";
}
```

Then:

```js
doc.id();          // internal ID
doc.routeKey();    // slug
doc.toRouteKey();  // slug, falling back to ID
```

---

## **4.6 Proxy-backed attribute access**

By default:

```js
static useProxy = true;
```

So model attributes can be used naturally:

```js
doc.title = "Updated";
console.log(doc.slug);
```

Explicit access remains available:

```js
doc.set("title", "Updated");
doc.get("title");
```

---

## **4.7 Store param binding**

`Model.bindParam()` registers a Store param resolver:

```js
Doc.bindParam("doc", {
  routeParam: "slug",
  where: /^[a-z0-9-]+$/i,
  ttlMs: 60_000
});
```

This lets route values resolve to model instances while preserving the module’s raw-cache rule.

Importantly, `bindParam()` disables Store-level caching for resolved model instances by passing `cache: "none"`, leaving model caching under `Model.upsert()`.

---

## **4.8 Custom fetcher support**

Applications can replace built-in `fetch()` behavior with:

```js
static fetcher = async (method, url, opts) => {
  // custom transport
};
```

This supports:

* SSR transports
* custom auth headers
* CSRF / nonce handling
* retry wrappers
* test doubles
* non-browser request layers

---

# **5. Current Source Snapshot Changelog**

## **5.1 Initial production documentation release**

This documentation set establishes the official reference for the current `Model.js` source snapshot.

### **Added documentation coverage**

* module philosophy
* mental model
* static API reference
* instance API reference
* options tables
* identity map behavior
* cache behavior
* Store param binding
* request/response behavior
* dirty tracking
* route-key behavior
* recipes
* performance notes
* debugging guide
* security notes
* compatibility guide
* FAQ
* reference appendix
* publishing guide
* single-file assembled documentation draft

### **Confirmed public exports**

```js
HttpError
Model
ModelQuery
```

### **Confirmed core model features**

```txt
find
findByRouteKey
list
query
upsert
peek
select
save
delete
refresh
commit
rollback
identity
bindParam
```

### **Confirmed integration points**

```txt
Store.models
Store.cache
Store.param(...)
fetch / custom fetcher
cache.select(...)
cache.subscribe(...)
```

---

# **6. Migration Guide: From Plain Fetch Calls to `Model`**

## **6.1 Before**

A plain frontend data layer often looks like this:

```js
async function loadDoc(id) {
  const res = await fetch(`/api/docs/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(res.statusText);
  return await res.json();
}

async function saveDoc(doc) {
  const res = await fetch(`/api/docs/${encodeURIComponent(doc.id)}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(doc)
  });

  if (!res.ok) throw new Error(res.statusText);

  return await res.json();
}
```

This works, but it repeats:

* URL construction
* body serialization
* error handling
* cache policy
* update policy
* record identity handling

---

## **6.2 After**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = await Doc.find(1);

doc.title = "Updated";

await doc.save();
```

`Model.js` centralizes the record lifecycle.

---

## **6.3 Migration steps**

### **Step 1 — Create one subclass per API resource**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}
```

### **Step 2 — Replace manual GET-by-ID with `find()`**

```js
const doc = await Doc.find(1);
```

### **Step 3 — Replace manual list requests with `list()`**

```js
const docs = await Doc.list({
  page: 1,
  limit: 20
});
```

### **Step 4 — Replace manual update calls with `save()`**

```js
doc.title = "Updated";
await doc.save();
```

### **Step 5 — Replace manual delete calls with `delete()`**

```js
await doc.delete();
```

### **Step 6 — Add route keys where needed**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}
```

### **Step 7 — Add Store param binding where routes need model resolution**

```js
Doc.bindParam("doc", {
  routeParam: "slug",
  where: /^[a-z0-9-]+$/i
});
```

---

# **7. Migration Guide: From Plain Cache Objects to Raw Model Cache**

## **7.1 Before**

A plain cache may store whatever the app gives it:

```js
const cache = new Map();

cache.set("doc:1", {
  id: 1,
  title: "Intro"
});
```

or sometimes even live objects:

```js
cache.set("doc:1", new Doc(...));
```

---

## **7.2 After**

`Model.js` keeps the cache raw by design:

```js
Doc.upsert({
  id: 1,
  title: "Intro"
});
```

Then uses:

```js
Doc.peek(1);
Doc.find(1);
Doc.select(1);
Doc.from(raw);
```

to return model instances.

---

## **7.3 Migration rule**

Do **not** put model instances into the persistent cache.

Use:

```js
Doc.upsert(rawPayload);
```

not:

```js
Doc.getCache().set(Doc.cacheKey(id), modelInstance);
```

---

# **8. Migration Guide: From ID-only Routing to Route Keys**

## **8.1 Before**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
}
```

URL behavior:

```txt
/api/docs/1
```

---

## **8.2 After**

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}
```

URL behavior for existing records:

```txt
/api/docs/intro-to-rawnode
```

---

## **8.3 Migration checklist**

Before setting `routeKeyName`, confirm:

* the backend accepts route-key item URLs
* returned payloads include the route key field
* route keys are stable enough for cache indexing
* save/delete/refresh should use the route key
* route keys are constrained with `where` when bound to Store params

If the backend uses custom item URLs, override:

```js
static showUrl(key) {
  return `/api/docs/by-slug/${encodeURIComponent(String(key ?? ""))}`;
}
```

---

# **9. Migration Guide: From Independent Instances to Identity Mapping**

## **9.1 Before**

Without identity mapping, separate loads can create separate objects:

```js
const a = rawToDoc({ id: 1 });
const b = rawToDoc({ id: 1 });

console.log(a === b); // false
```

---

## **9.2 After**

With `Model` identity enabled by default:

```js
const a = Doc.from({ id: 1 });
const b = Doc.from({ id: 1 });

console.log(a === b); // true
```

---

## **9.3 Migration impact**

Identity mapping is helpful when:

* multiple components edit the same record
* route changes reuse the same data
* cache updates should hydrate existing instances
* dirty local edits should be preserved

Identity mapping can be surprising when:

* you expected isolated object copies
* you process large read-only lists
* you keep many IDs alive for a long session

---

## **9.4 Disable identity for disposable records**

```js
class AuditLog extends Model {
  static endpoint = "/api/audit-logs";
}

AuditLog.identity(false);
```

---

## **9.5 Keep identity but disable cache subscriptions**

```js
Doc.identity({
  enabled: true,
  subscribe: false,
  preserveDirty: true
});
```

This gives object reuse without live cache subscription fan-out.

---

# **10. Migration Guide: From Deep Dirty Checks to Shallow Dirty Tracking**

## **10.1 Confirmed behavior**

`Model.js` dirty tracking is shallow and top-level.

It compares current serialized values against `_original` using strict inequality.

Good fit:

```js
{
  id: 1,
  title: "Intro",
  slug: "intro",
  published: true
}
```

Risky fit:

```js
{
  id: 1,
  tags: ["js", "reactive"],
  settings: { compact: true },
  published_at: new Date()
}
```

---

## **10.2 Migration recommendation**

For edit-heavy models, normalize complex fields.

### **Before**

```js
doc.settings = {
  theme: "dark",
  compact: true
};
```

### **After**

```js
doc.theme = "dark";
doc.compact = true;
```

or keep the complex object but handle deep comparison outside `Model.js`.

---

# **11. Breaking-Change Awareness**

This section does not claim historical breaking changes. It identifies behaviors that may be breaking **when adopting** `Model.js` from another data layer.

## **11.1 Cache stores raw objects only**

Adoption impact:

```txt
Do not store class instances in model cache.
```

## **11.2 Identity is enabled by default**

Adoption impact:

```txt
Two loads of the same primary key may return the same object.
```

## **11.3 Proxy mode is enabled by default**

Adoption impact:

```txt
Attribute access works through Proxy, but method-return chaining may expose raw target behavior.
```

## **11.4 Dirty tracking is shallow**

Adoption impact:

```txt
Nested objects, arrays, and Dates may produce surprising dirty state.
```

## **11.5 Existing-record URLs use route key**

Adoption impact:

```txt
If routeKeyName is set, save/delete/refresh use getRouteKey().
```

## **11.6 Custom fetchers bypass built-in request behavior**

Adoption impact:

```txt
Custom fetchers must implement parsing, credentials, errors, and signal handling themselves.
```

---

# **12. Upgrade Notes for Teams**

## **12.1 Recommended app-wide base model**

Teams should create a shared base model rather than repeating transport policy in every resource.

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

Then resource models stay small:

```js
export class Doc extends ApiModel {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}
```

---

## **12.2 Recommended testing base**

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

class TestModel extends Model {
  static cache = createTestCache();
  static useProxy = false;
}
```

Use this to avoid:

* persistent cache leakage
* shared identity state
* Proxy surprises in assertions

---

## **12.3 Reset between tests**

```js
afterEach(() => {
  TestDoc.clearIdentityMap();
  TestDoc.getCache().clear?.();
});
```

If lifecycle listeners are registered during tests:

```js
TestDoc._events = new Map();
```

This is internal-by-convention, but practical in test-only cleanup.

---

# **13. Release Notes: Developer Experience**

## **13.1 What developers gain**

Developers can now define one class per API resource:

```js
class Product extends Model {
  static endpoint = "/api/products";
  static routeKeyName = "slug";
}
```

and immediately get:

```js
await Product.find(1);
await Product.findByRouteKey("my-product");
await Product.list({ page: 1 });

product.price = 1999;

if (product.isDirty()) {
  await product.save();
}
```

The result is less repeated glue code and more consistent application behavior.

---

## **13.2 What teams should standardize**

Teams should decide:

* shared base model or per-resource fetchers
* proxy mode or explicit mode
* identity defaults
* cache TTL policy
* route-key conventions
* payload allowlisting for sensitive resources
* Store param binding patterns
* test cache setup

---

## **13.3 Recommended naming convention**

Use singular class names and plural endpoints:

```js
class User extends ApiModel {
  static endpoint = "/api/users";
}
```

```js
class Doc extends ApiModel {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}
```

```js
class AuditLog extends ApiModel {
  static endpoint = "/api/audit-logs";
}
```

---

# **14. Release Notes: Security**

`Model.js` improves data-layer safety in several ways:

* dynamic item URL keys are encoded
* query strings are built through `URLSearchParams`
* JSON request bodies are serialized predictably
* failed responses can become structured `HttpError` objects
* cache storage remains raw-data-oriented
* Store param binding avoids Store-caching live model instances

But teams must still handle:

* server authorization
* CSRF/nonces
* output escaping
* sensitive field filtering
* cache persistence policy
* custom fetcher hardening

---

## **14.1 Recommended security note for changelog**

```md
Security note: `Model.js` does not sanitize HTML, authorize requests, inject CSRF tokens, or filter sensitive fields automatically. Applications should avoid caching secrets in ordinary model attributes and should use explicit `toJSON()` or `upsert()` normalization when payloads contain server-only fields.
```

---

# **15. Release Notes: Performance**

`Model.js` includes several performance-friendly decisions:

* cache-first `find()`
* in-flight de-duplication for `find()`
* raw-object cache storage
* optional identity reuse
* optional identity subscriptions
* simple top-level dirty tracking
* lightweight `ModelQuery`

The main performance tradeoffs are:

* large lists perform per-record `upsert()` work
* `hydrated` listeners can run many times
* identity subscriptions retain live instances
* dirty tracking scales with top-level field count
* `save()` and `refresh()` perform clone/serialization work

---

## **15.1 Recommended performance note for changelog**

```md
Performance note: `find()` is cache-first and de-duplicates simultaneous loads for the same model/key. `list()` intentionally performs per-record cache/materialization work and does not include the same in-flight de-duplication layer. For high-volume read-only records, consider disabling identity or subscriptions.
```

---

# **16. Release Notes: Compatibility**

`Model.js` is intended for modern JavaScript environments.

The module expects or benefits from:

* ES modules
* classes and static fields
* `Map`
* `Set`
* `Proxy`, unless `useProxy = false`
* `URLSearchParams`
* `fetch`, unless `fetcher` is provided
* `structuredClone`, optional
* `FormData`, optional and guarded
* `AbortSignal`, optional and caller-provided

---

## **16.1 Recommended compatibility note for changelog**

```md
Compatibility note: `Model.js` can be imported in modern browser and server-like JavaScript environments. Network operations require global `fetch()` or a custom `static fetcher`. Proxy-backed attribute access requires `Proxy`; set `static useProxy = false` for explicit `get()` / `set()` access.
```

---

# **17. Release Notes: Store Integration**

The default Store is a major integration partner.

Confirmed Store-facing expectations:

* `store.models` is preferred for model caching
* `store.cache` is fallback cache storage
* `store.param(...)` is required for `Model.bindParam(...)`
* Store param resolution can validate route values with `where`
* Store reverse serialization can use `toRouteKey()` / `getRouteKey()`

The provided Store includes model-like param transforms and a dedicated model cache. 

---

## **17.1 Recommended Store integration note**

```md
Store note: `Model.getCache()` resolves to `static cache`, then `store.models`, then `store.cache`. `Model.bindParam()` requires `Store.param(...)` and intentionally disables Store-level param caching of live model instances so model cache entries remain raw JSON-like data.
```

---

# **18. Release Notes: Known Sharp Edges**

Publish this section prominently for adopters.

## **18.1 `commit()` is local only**

```js
doc.commit();
```

does not send a request.

Use:

```js
await doc.save();
```

for remote persistence.

---

## **18.2 Dirty tracking is shallow**

Top-level objects, arrays, and `Date` values may produce surprising dirty state.

---

## **18.3 Proxy method-return caveat**

In proxy mode, methods returning `this` return the underlying model target.

Prefer:

```js
doc.set("title", "Updated");
console.log(doc.title);
```

over:

```js
doc.set("title", "Updated").title;
```

---

## **18.4 `delete()` does not wipe attributes**

After deletion:

```js
doc.exists;   // false
doc.toJSON(); // previous attrs still available
```

---

## **18.5 `delete()` does not explicitly remove route-index entries**

The primary raw record cache key is removed, but the route-key index entry is not explicitly deleted by this file.

---

## **18.6 `save()` expects a single-record response**

Good:

```json
{ "data": { "id": 1, "title": "Saved" } }
```

Risky:

```json
[{ "id": 1, "title": "Saved" }]
```

---

## **18.7 Custom fetchers bypass built-in safeguards**

A custom fetcher must preserve:

* JSON serialization
* `FormData` behavior
* credentials
* abort signals
* response parsing
* `HttpError` conversion

where those behaviors are needed.

---

# **19. Suggested `CHANGELOG.md` Entry**

```md
## RawNode Reactive Model — Current Source Snapshot

### Added

- Added endpoint-backed `Model` base class for frontend MVC records.
- Added `HttpError` for structured HTTP failures.
- Added `ModelQuery` for fluent list parameter building.
- Added cache-first `find()` with in-flight request de-duplication.
- Added `list()`, `findByRouteKey()`, `upsert()`, `peek()`, and `select()`.
- Added raw-object cache strategy for model data.
- Added in-memory identity map with configurable `enabled`, `subscribe`, and `preserveDirty`.
- Added dirty tracking through `isDirty()` and `dirtyKeys()`.
- Added local state helpers `commit()` and `rollback()`.
- Added remote lifecycle methods `refresh()`, `save()`, and `delete()`.
- Added route helpers `id()`, `routeKey()`, `getRouteKey()`, and `toRouteKey()`.
- Added proxy-backed attribute access by default.
- Added lifecycle event hooks: `hydrated`, `saving`, `saved`, `deleting`, and `deleted`.
- Added `bindParam()` integration with Store param resolution.
- Added custom `fetcher` override support.

### Notes

- Model cache entries are raw JSON-like objects, not live model instances.
- Identity map state is in-memory only.
- Dirty tracking is shallow and top-level.
- Existing-record URLs use `getRouteKey()`.
- `commit()` is local cache persistence, not remote save.
- `delete()` removes the primary raw cache entry and identity entry, but does not explicitly remove route-index entries.
```

---

# **20. Suggested Migration Announcement**

````md
# Migrating to RawNode Reactive Model

RawNode Reactive now includes a production-ready frontend model base at:

`resources/assets/js/reactive/core/Model.js`

Use it when your frontend needs endpoint-backed records with caching, identity reuse, dirty tracking, and route-key support.

## Before

Manual fetch and save code often repeats request, cache, and serialization logic.

## After

Define a model subclass:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}
````

Then use:

```js
const doc = await Doc.findByRouteKey("intro");

doc.title = "Updated";

await doc.save();
```

## Migration checklist

* Define one subclass per API resource.
* Set `endpoint`.
* Set `primaryKey` only if it is not `id`.
* Set `routeKeyName` only when the backend supports route-key item URLs.
* Use `find()` instead of manual GET-by-ID.
* Use `list()` instead of manual collection fetches.
* Use `save()` instead of manual POST/PUT.
* Use `delete()` instead of manual DELETE.
* Use `bindParam()` for route-model resolution.
* Avoid putting sensitive fields into persistent model caches.

````

---

# **21. Suggested Internal Adoption Checklist**

Use this checklist before converting a resource to `Model`.

## **21.1 API contract**

- endpoint is known
- primary key field is known
- route key field is known, if any
- list response shape is known
- show response shape is known
- save response shape is known
- delete response behavior is known

## **21.2 Model subclass**

- `endpoint` defined
- `primaryKey` overridden only if needed
- `routeKeyName` set only if supported
- `showUrl()` overridden if item URL is nonstandard
- `toJSON()` overridden if payload allowlisting is needed

## **21.3 Cache policy**

- default `store.models` is acceptable
- sensitive data is filtered or uses volatile cache
- TTL is configured if freshness matters
- identity strategy is selected intentionally

## **21.4 Transport policy**

- built-in fetch is sufficient, or
- shared custom `fetcher` exists
- CSRF/nonces handled if required
- auth headers handled if required
- abort signal passed through
- non-OK responses throw structured errors

## **21.5 Testing policy**

- test cache is isolated
- fetcher is mocked or replaced
- identity map is cleared between tests
- lifecycle listeners are cleaned up

---

# **22. Suggested Version Note**

Use this at the top of versioned documentation:

```md
> Version Note  
> This page documents `resources/assets/js/reactive/core/Model.js` from the current RawNode Reactive source snapshot. If your local source differs, treat your local source file as the final source of truth.
````

This avoids overclaiming a semantic version not present in the provided source.

---

# **23. Suggested Maintainer Notes**

## **23.1 If adding a new static method**

Update:

* API reference
* method index
* quick examples
* performance table if relevant
* troubleshooting if it changes behavior

## **23.2 If changing identity behavior**

Update:

* identity map chapter
* performance chapter
* debugging chapter
* FAQ
* migration notes

## **23.3 If changing cache behavior**

Update:

* architecture chapter
* cache API reference
* security notes
* compatibility notes
* Store integration notes

## **23.4 If changing request behavior**

Update:

* `request()` reference
* custom fetcher guidance
* security notes
* compatibility notes
* changelog

## **23.5 If adding relation or validation behavior**

Document it as a real new feature.

Do not imply it exists in current docs until the source implements it.

---

# **24. Suggested Release Readiness Checklist**

Before publishing a release that includes `Model.js`, verify:

| Area              | Check                                                 |
| ----------------- | ----------------------------------------------------- |
| Exports           | `HttpError`, `Model`, and `ModelQuery` are exported   |
| Store import      | `Model.js` imports the intended default Store         |
| Endpoint behavior | `indexUrl()` and `showUrl()` match expected URL rules |
| Cache behavior    | cache entries remain raw objects                      |
| Identity behavior | identity map is per subclass                          |
| Dirty behavior    | dirty tracking matches expected shallow semantics     |
| Save behavior     | create/update method and URL selection are correct    |
| Delete behavior   | cache cleanup behavior is understood                  |
| Store binding     | `bindParam()` works with provided Store               |
| Transport         | built-in `fetch()` or custom `fetcher` is available   |
| Security          | sensitive payloads are filtered or not cached         |
| Tests             | identity and cache state are reset between tests      |

---

# **25. Summary**

This release-note and migration chapter gives teams a practical adoption path for `Model.js`.

The important adoption message is:

```txt
Model.js is not just a fetch wrapper.
It is a frontend record lifecycle layer.
```

It standardizes:

* how records are loaded
* how records are cached
* how live instances are reused
* how edits are tracked
* how route keys are serialized
* how Store param resolution connects to model loading
* how persistence flows through save/delete/refresh

The strongest migration strategy is:

1. define a shared `ApiModel`
2. define one subclass per resource
3. keep payloads JSON-like
4. use `routeKeyName` intentionally
5. use `bindParam()` for route-model resolution
6. use `toJSON()` overrides for payload allowlisting
7. reset identity/cache state in tests and auth transitions

This gives RawNode Reactive applications a clean, predictable model layer that scales from small widgets to full frontend MVC.

---

Reply: **“Begin Chapter 16”** to continue with an optional final generated `Model.md` file artifact plan.

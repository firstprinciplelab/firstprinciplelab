# **RawNode Reactive — `core/Model.js` Documentation**

## **CHAPTER 11 — FAQ**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter answers the questions developers are most likely to ask after using `Model.js` in real projects.

It focuses on practical decisions:

* identity map behavior
* cache semantics
* route keys
* proxy access
* dirty tracking
* request customization
* Store param binding
* SSR and hydration
* save/delete edge cases

Every answer is grounded in the confirmed `Model.js` source and its provided `Store.js` integration surface. `Model.js` stores raw JSON-like objects in cache, creates model instances on demand, provides ActiveRecord-ish CRUD, supports identity mapping, and optionally binds Store params through `bindParam()`.  The provided `Store.js` exposes the `models` cache and `param(...)` registry that `Model.bindParam()` integrates with. 

---

# **2. General Usage FAQ**

---

## **2.1 Is `Model.js` a full ORM?**

No.

`Model.js` is **ActiveRecord-ish**, but it is not a full ORM.

It provides:

* `find()`
* `findByRouteKey()`
* `list()`
* `query()`
* `save()`
* `delete()`
* `refresh()`
* cache integration
* identity-map reuse
* dirty tracking
* route-key helpers
* Store param binding

It does **not** provide built-in:

* schema definitions
* relation loading
* eager loading
* migrations
* validation rules
* database query syntax
* computed relations
* server-side authorization

### **Correct mental model**

```txt
Model.js = frontend endpoint-backed record abstraction
```

not:

```txt
Model.js = complete relational ORM
```

---

## **2.2 What is the smallest useful model subclass?**

The smallest useful network-backed subclass only needs `endpoint`.

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
}
```

This gives you:

```js
const doc = await Doc.find(1);

doc.title = "Updated";
await doc.save();

await doc.delete();
```

The defaults are:

```js
primaryKey = "id";
routeKeyName = null; // falls back to primaryKey
cachePrefix = "model";
useProxy = true;
```

---

## **2.3 Do I need to use the RawNode Store to use `Model.js`?**

For normal model operations, you need a compatible cache. The easiest path is to use the default Store because `Model.js` imports it and uses `store.models` by default.

However, you can override the cache:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static cache = myCache;
}
```

Your cache should provide the methods required by the features you use:

| Feature                | Required Cache Methods |
| ---------------------- | ---------------------- |
| `upsert()`             | `set()`                |
| `peek()`               | `get()`                |
| `delete()` cleanup     | `del()`                |
| `select()`             | `select()`             |
| identity subscriptions | `subscribe()`          |

`bindParam()` specifically requires a Store with `param(...)`.

---

## **2.4 Can I use `Model.js` without a router?**

Yes.

The router integration is optional.

These work without a router:

```js
await Doc.find(1);
await Doc.list();
await doc.save();
await doc.delete();
```

Router-friendly helpers exist because models often appear in routes:

```js
doc.getRouteKey();
doc.toRouteKey();
Doc.findByRouteKey("intro-to-rawnode");
Doc.bindParam("doc", { routeParam: "slug" });
```

But none of those require you to use a particular router module.

---

# **3. Cache FAQ**

---

## **3.1 Does the cache store model instances?**

No.

This is one of the most important rules in the module:

> The cache stores **raw JSON-like objects**, not `Model` instances.

That means this is the intended cache shape:

```js
{
  id: 1,
  title: "Intro",
  slug: "intro"
}
```

not:

```js
new Doc({ id: 1, title: "Intro" })
```

### **Why this matters**

Raw cache data is easier to:

* persist
* broadcast
* hydrate
* serialize
* inspect
* sync across tabs

Live model behavior is reconstructed with:

```js
Doc.from(raw);
```

or through higher-level methods like:

```js
Doc.find(1);
Doc.peek(1);
Doc.select(1);
```

---

## **3.2 What does `upsert()` actually do?**

`upsert()` is the main raw-cache write method.

For a single record, it:

1. unwraps `{ data: ... }` or `{ item: ... }` payloads
2. extracts the primary key
3. writes the raw object into cache
4. writes a route-key → primary-key mapping when possible
5. returns a model instance through `from()`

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
```

This writes both:

```txt
model:Doc:1
model:Doc:route:intro
```

assuming default `cachePrefix`.

---

## **3.3 What is the difference between `peek()` and `find()`?**

`peek()` is synchronous and cache-only.

```js
const doc = Doc.peek(1);
```

It never performs a request.

`find()` is cache-first, then network.

```js
const doc = await Doc.find(1);
```

Its behavior is:

1. check cache unless `force: true`
2. return cached model if found
3. otherwise perform `GET`
4. write response into cache
5. return a model instance

### **Use `peek()` when:**

* you only want local data
* a cache miss should return `null`
* no network should happen

### **Use `find()` when:**

* you want the record, from cache or server
* a cache miss should fetch
* duplicate simultaneous requests should be de-duplicated

---

## **3.4 Does `find()` always hit the network?**

No.

By default, `find()` is cache-first.

```js
const doc = await Doc.find(1);
```

If `Doc.peek(1)` returns a cached instance, `find()` returns it immediately.

To force a request:

```js
const doc = await Doc.find(1, {
  force: true
});
```

---

## **3.5 Does `list()` cache returned records?**

Yes, when returned records contain primary keys.

```js
const docs = await Doc.list({ page: 1 });
```

If the response resolves to an array of objects, `list()` calls `upsert()` for each object.

That means records from list responses can later be reused by:

```js
Doc.peek(id);
await Doc.find(id);
await Doc.findByRouteKey(slug);
```

### **Important**

`list()` does **not** de-duplicate concurrent list requests the way `find()` de-duplicates concurrent single-record requests.

---

## **3.6 Does `delete()` clear the whole cache state for a record?**

It clears the primary raw record cache entry and forgets the identity-map instance.

It does **not** explicitly delete the route-key index entry.

So after:

```js
await doc.delete();
```

this entry is removed:

```txt
model:Doc:<id>
```

but this may remain until overwritten, expired, or cleared by broader cache logic:

```txt
model:Doc:route:<slug>
```

### **Practical impact**

Usually this means an extra stale route-index lookup, not exposed deleted data, because the raw record entry itself is gone.

---

# **4. Identity Map FAQ**

---

## **4.1 What is the identity map?**

The identity map keeps **one live object instance per primary key** for a model subclass.

With identity enabled:

```js
const a = Doc.from({ id: 1, title: "Intro" });
const b = Doc.from({ id: 1, title: "Intro" });

console.log(a === b); // true
```

This is useful when multiple parts of your app refer to the same record.

---

## **4.2 Is identity mapping enabled by default?**

Yes.

The default identity configuration is:

```js
{
  enabled: true,
  subscribe: true,
  preserveDirty: true
}
```

Meaning:

* reuse live instances by primary key
* subscribe instances to cache updates when supported
* preserve dirty local fields during identity hydration

---

## **4.3 How do I disable identity mapping?**

Call:

```js
Doc.identity(false);
```

After that:

```js
const a = Doc.from({ id: 1 });
const b = Doc.from({ id: 1 });

console.log(a === b); // false
```

This is useful for:

* audit logs
* bulk imports
* disposable records
* read-only snapshots
* tests that need fresh instances

---

## **4.4 Can I disable identity for only one `from()` call?**

Yes.

```js
const isolated = Doc.from(raw, {
  identity: false
});
```

This creates a fresh instance even if identity is normally enabled.

---

## **4.5 Does the identity map persist across page reloads?**

No.

The identity map is in-memory only.

Raw cache data may persist depending on your cache implementation, but live model instances do not persist.

After a page reload:

```js
Doc.getIdentity(1); // null until materialized again
```

---

## **4.6 When should I clear the identity map?**

Clear it when the app crosses a major state boundary.

Examples:

```js
Doc.clearIdentityMap();
```

Use this on:

* logout
* user switch
* tenant switch
* test teardown
* leaving a large work area
* clearing sensitive runtime state

For one record:

```js
Doc.forgetIdentity(id);
```

---

## **4.7 Why do local edits survive new data from the cache?**

Because default identity hydration uses:

```js
preserveDirty: true
```

If the current model is dirty, `_identityHydrate()` updates only non-dirty fields.

Example:

```js
const doc = Doc.from({
  id: 1,
  title: "Published",
  slug: "intro"
});

doc.title = "Local draft";

Doc.from({
  id: 1,
  title: "Server title",
  slug: "intro-v2"
});

console.log(doc.title); // "Local draft"
console.log(doc.slug);  // "intro-v2"
```

### **Disable this when remote state must always win**

```js
Doc.identity({
  enabled: true,
  subscribe: true,
  preserveDirty: false
});
```

This is often better for permission-like or server-authoritative state.

---

# **5. Proxy Attribute FAQ**

---

## **5.1 Why can I write `doc.title` instead of `doc.get("title")`?**

Because `Model.useProxy` defaults to `true`.

The constructor returns a Proxy that:

* reads unknown properties from `_attrs`
* writes unknown properties into `_attrs`
* keeps real methods like `save()` and `delete()` available

```js
const doc = new Doc({ title: "Intro" });

console.log(doc.title); // "Intro"

doc.title = "Updated";

console.log(doc.get("title")); // "Updated"
```

---

## **5.2 How do I disable proxy behavior?**

Set:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static useProxy = false;
}
```

Then use explicit methods:

```js
const doc = new Doc({ title: "Intro" });

console.log(doc.title);        // undefined
console.log(doc.get("title")); // "Intro"

doc.set("title", "Updated");
```

---

## **5.3 Why does `doc.set(...).title` not work like I expected?**

In proxy mode, methods are bound to the underlying model target.

When a method returns `this`, it returns the raw underlying instance, not necessarily the outer Proxy.

So this can surprise you:

```js
const returned = doc.set("title", "Updated");

console.log(returned.get("title")); // works
console.log(returned.title);        // may not use proxy access
```

### **Safer pattern**

```js
doc.set("title", "Updated");
console.log(doc.title);
```

or:

```js
const returned = doc.set("title", "Updated");
console.log(returned.get("title"));
```

---

## **5.4 What happens if an attribute name conflicts with a method?**

The real instance property or method wins.

For example, if `_attrs` contains a field called `"save"`, this still resolves to the instance method:

```js
doc.save; // method, not attribute
```

To access the attribute directly:

```js
doc.get("save");
```

### **Best practice**

Avoid attribute names that collide with model methods or internal fields.

---

## **5.5 Should I use proxy access or explicit `get()` / `set()`?**

Both are valid.

### **Use proxy access when:**

* you want natural UI code
* your attributes do not collide with model methods
* you value concise syntax

```js
doc.title = "Updated";
```

### **Use explicit access when:**

* you want maximum predictability
* you are writing tests
* you dislike Proxy semantics
* you need to avoid method-return caveats

```js
doc.set("title", "Updated");
```

---

# **6. Dirty Tracking FAQ**

---

## **6.1 What does “dirty” mean?**

A model is dirty when its current serialized attributes differ from its `_original` snapshot.

```js
const doc = new Doc({ title: "Old" });

doc.title = "New";

console.log(doc.isDirty());   // true
console.log(doc.dirtyKeys()); // ["title"]
```

---

## **6.2 When is `_original` updated?**

`_original` is updated when:

* the model is constructed
* identity hydration performs a canonical replace
* `commit()` succeeds with an ID
* `save()` succeeds
* `refresh()` succeeds
* `_identityHydrate()` updates non-dirty keys in dirty-preserving mode

---

## **6.3 Is dirty tracking deep?**

No.

Dirty tracking is shallow and top-level.

It compares:

```js
now[k] !== orig[k]
```

This is excellent for flat JSON-like records.

It is less reliable for top-level:

* arrays
* objects
* Dates
* class instances

### **Best fit**

```js
{
  title: "Intro",
  slug: "intro",
  published: true
}
```

### **Riskier fit**

```js
{
  tags: ["js", "rawnode"],
  settings: { dark: true },
  published_at: new Date()
}
```

---

## **6.4 Why is my model dirty immediately after construction?**

Most likely because it contains top-level objects, arrays, or Dates.

The constructor clones `_original`, and dirty tracking compares current top-level values strictly.

So object references may differ even when content looks the same.

### **Fix**

Prefer normalized primitive fields at the top level, or manage deep comparison outside `Model.js`.

---

## **6.5 What is the difference between `commit()` and `save()`?**

`commit()` is local.

```js
doc.commit();
```

It:

* writes current `toJSON()` into cache if an ID exists
* resets `_original`
* sets `exists = true`
* does **not** make a request

`save()` is remote.

```js
await doc.save();
```

It:

* emits `saving`
* sends `POST` or `PUT`
* upserts the server response
* updates the current instance
* resets `_original`
* emits `saved`

### **Rule**

```txt
commit() = local cache checkpoint
save()   = remote persistence
```

---

## **6.6 Does `rollback()` undo a save?**

No.

`rollback()` only restores `_attrs` from the current `_original` snapshot.

If you already called `save()`, then `_original` was updated to the saved server state.

```js
doc.title = "Draft";
doc.rollback(); // returns to pre-draft state

await doc.save();
doc.rollback(); // returns to saved state, not pre-save state
```

---

# **7. Save, Refresh, and Delete FAQ**

---

## **7.1 How does `save()` decide between `POST` and `PUT`?**

It checks `exists`.

```js
const method = this.exists ? "PUT" : "POST";
```

### **New model**

```js
const doc = new Doc({ title: "New" });

await doc.save(); // POST /api/docs
```

### **Existing model**

```js
const doc = new Doc({ id: 1, title: "Existing" });

await doc.save(); // PUT /api/docs/1
```

A model is considered existing when:

* `opts.exists` is truthy, or
* its primary key field is present

---

## **7.2 Can I use `PATCH` instead of `PUT`?**

Yes.

```js
await doc.save({
  method: "PATCH"
});
```

You can also override the URL:

```js
await doc.save({
  method: "PATCH",
  url: "/api/docs/1/title"
});
```

---

## **7.3 Why is `save()` using a slug URL instead of an ID URL?**

Because existing records use:

```js
this.getRouteKey()
```

If you configured:

```js
static routeKeyName = "slug";
```

then `save()` uses the slug when available.

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const doc = new Doc({
  id: 1,
  slug: "intro",
  title: "Intro"
});

await doc.save(); // PUT /api/docs/intro
```

If your backend expects ID URLs for updates, do not set `routeKeyName`, or override `showUrl()` / pass `url`.

---

## **7.4 What should the server return after `save()`?**

A single-record payload.

Good:

```json
{
  "data": {
    "id": 1,
    "title": "Saved"
  }
}
```

Good:

```json
{
  "id": 1,
  "title": "Saved"
}
```

Risky:

```json
[
  {
    "id": 1,
    "title": "Saved"
  }
]
```

`save()` expects to update the current instance from a single saved model result.

---

## **7.5 What does `refresh()` do?**

`refresh()` reloads the current model by route key and replaces the current instance state.

```js
await doc.refresh();
```

It calls:

```js
this.constructor.findByRouteKey(this.getRouteKey(), {
  force: true,
  ...opts
});
```

Then it copies the fresh model’s JSON into the current instance.

---

## **7.6 Can `refresh()` use the cache instead of forcing the network?**

Yes.

Although `refresh()` defaults to `force: true`, caller options are spread after that default.

```js
await doc.refresh({
  force: false
});
```

That allows cache-first behavior.

---

## **7.7 Why does `delete()` return `false`?**

Because the model was not marked as existing.

```js
const doc = new Doc({ title: "Draft" });

const ok = await doc.delete();

console.log(ok); // false
```

`delete()` does nothing when:

```js
this.exists === false
```

---

## **7.8 Does `delete()` clear the model’s attributes?**

No.

It sets:

```js
this.exists = false;
```

and clears cache/identity state when possible.

It does **not** wipe `_attrs`.

That means after deletion:

```js
console.log(doc.toJSON()); // still contains previous attributes
console.log(doc.exists);   // false
```

This can be useful for UI confirmation screens, but do not treat the object as persisted anymore.

---

# **8. Route-Key FAQ**

---

## **8.1 What is the difference between `id()` and `routeKey()`?**

`id()` reads the primary key.

```js
doc.id();
```

`routeKey()` reads the configured route key.

```js
doc.routeKey();
```

Example:

```js
class Doc extends Model {
  static primaryKey = "id";
  static routeKeyName = "slug";
}

const doc = new Doc({
  id: 1,
  slug: "intro"
});

doc.id();       // 1
doc.routeKey(); // "intro"
```

---

## **8.2 What does `getRouteKey()` return?**

It returns:

```js
this.routeKey() ?? this.id()
```

So it prefers the route key and falls back to the primary key.

```js
doc.getRouteKey();
```

`toRouteKey()` is an alias:

```js
doc.toRouteKey();
```

---

## **8.3 When should I use `routeKeyName`?**

Use it when public URLs should use a field like:

* `slug`
* `uuid`
* `handle`
* `username`

Example:

```js
class User extends Model {
  static endpoint = "/api/users";
  static routeKeyName = "username";
}
```

Then:

```js
user.toRouteKey(); // user.username
```

---

## **8.4 What if my API uses `/api/docs/by-slug/:slug` instead of `/api/docs/:slug`?**

Override `showUrl()`.

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";

  static showUrl(key) {
    return `/api/docs/by-slug/${encodeURIComponent(String(key ?? ""))}`;
  }
}
```

This affects:

* `find()`
* `findByRouteKey()` fallback
* existing-record `save()`
* `delete()`

---

## **8.5 Does `findByRouteKey()` always avoid the network?**

No.

It first checks the route-key index:

```txt
routeKey -> id
```

If that mapping exists and the raw record is cached, it can return from cache.

Otherwise, it falls back to:

```js
this.find(routeValue, opts)
```

So the route value becomes the show identifier unless you override `showUrl()`.

---

# **9. Store Param Binding FAQ**

---

## **9.1 What does `Model.bindParam()` do?**

It registers a Store param resolver.

```js
Doc.bindParam("doc", {
  routeParam: "slug"
});
```

This lets the Store resolve a raw route value into a model:

```js
const doc = await store.resolveParam("doc", "intro");
```

It also helps reverse serialization through Store param logic:

```js
store.serializeParam("slug", doc);
```

---

## **9.2 Why does `bindParam()` pass `cache: "none"` to Store?**

Because `Model.js` intentionally does **not** want Store param caching to persist live model instances.

Instead:

* Store param resolution calls `Model.findByRouteKey()`
* `Model.findByRouteKey()` uses model cache behavior
* `Model.upsert()` stores raw data only

This preserves the raw-cache/live-instance split.

---

## **9.3 What happens if the Store has no `param()` method?**

`bindParam()` throws.

```js
Doc.bindParam("doc");
```

Error shape:

```txt
[Model:Doc] Store.param(...) is required to bind route params
```

Use the provided `Store.js` or a compatible Store implementation.

---

## **9.4 Can I constrain route params?**

Yes.

Use `where`.

```js
Doc.bindParam("doc", {
  routeParam: "slug",
  where: /^[a-z0-9-]+$/i
});
```

The provided Store supports `RegExp` or function constraints in its param resolver.

---

# **10. Request and Error FAQ**

---

## **10.1 What happens when a request fails?**

When using the built-in request path, non-OK responses throw `HttpError`.

```js
try {
  await Doc.find(999);
} catch (err) {
  if (err instanceof HttpError) {
    console.log(err.status);
    console.log(err.payload);
  }
}
```

`HttpError` includes:

* `name = "HttpError"`
* `status`
* `payload`
* message from `payload.message` when available, otherwise response status text

---

## **10.2 Can I customize headers per request?**

Yes.

```js
await Doc.find(1, {
  headers: {
    "Accept": "application/json"
  }
});
```

For save:

```js
await doc.save({
  headers: {
    "X-CSRF-Token": token
  }
});
```

For delete:

```js
await doc.delete({
  headers: {
    "X-CSRF-Token": token
  }
});
```

---

## **10.3 Can I replace the HTTP layer completely?**

Yes.

Set `static fetcher`.

```js
class Doc extends Model {
  static endpoint = "/api/docs";

  static fetcher = async (method, url, opts = {}) => {
    const res = await fetch(url, {
      method,
      body: opts.body == null ? undefined : JSON.stringify(opts.body),
      headers: {
        "Content-Type": "application/json",
        ...(opts.headers || {})
      },
      signal: opts.signal
    });

    return res.json();
  };
}
```

### **Important**

A custom fetcher bypasses built-in:

* JSON body handling
* `FormData` detection
* response parsing
* `HttpError` conversion
* credentials defaulting

So production fetchers should intentionally recreate the behavior they need.

---

## **10.4 Does `request()` automatically include CSRF tokens?**

No.

Add them through headers or a custom base model.

```js
await doc.save({
  headers: {
    "X-CSRF-Token": token
  }
});
```

Or:

```js
class ApiModel extends Model {
  static fetcher = async (method, url, opts = {}) => {
    const headers = {
      "Accept": "application/json",
      "X-CSRF-Token": getToken(),
      ...(opts.headers || {})
    };

    // request logic...
  };
}
```

---

## **10.5 Does `request()` support `FormData`?**

Yes, in the built-in path.

If the body is a `FormData` instance, the module does not force JSON serialization or JSON content type.

```js
const form = new FormData();
form.append("file", file);

await Doc.request("POST", "/api/docs", {
  body: form
});
```

---

## **10.6 Can requests be cancelled?**

Yes, when the transport honors `signal`.

Built-in fetch path:

```js
const controller = new AbortController();

const promise = Doc.find(1, {
  force: true,
  signal: controller.signal
});

controller.abort();

await promise;
```

Custom fetchers must pass `opts.signal` to their request implementation.

---

# **11. Events FAQ**

---

## **11.1 What lifecycle events exist?**

The confirmed events emitted by `Model.js` are:

| Event      | Emitted By | Arguments           |
| ---------- | ---------- | ------------------- |
| `hydrated` | `from()`   | `(model, raw)`      |
| `saving`   | `save()`   | `(model)`           |
| `saved`    | `save()`   | `(model, response)` |
| `deleting` | `delete()` | `(model)`           |
| `deleted`  | `delete()` | `(model)`           |

---

## **11.2 How do I listen for saves?**

```js
function onSaved(doc, response) {
  console.log("Saved:", doc.id(), response);
}

Doc.on("saved", onSaved);
```

Remove it with:

```js
Doc.off("saved", onSaved);
```

---

## **11.3 Are event handlers awaited?**

Yes, if they return promises.

```js
Doc.on("saving", async (doc) => {
  await normalizeBeforeSave(doc);
});
```

`save()` waits for `saving` before sending the request.

---

## **11.4 Do event handler errors stop the lifecycle?**

No.

`emit()` catches handler errors and logs a warning.

That means a failing listener does not intentionally abort `save()` or `delete()`.

If you need validation that blocks save, implement it directly before calling `save()` or override `save()` in your subclass.

---

## **11.5 Are events isolated per subclass?**

The identity map is explicitly initialized per subclass.

The event registry is a static `_events` map on the base class and is not explicitly re-initialized per subclass in the shown code.

### **Practical recommendation**

For isolated event registries, shadow `_events` on the subclass:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static _events = new Map();
}
```

This avoids listener sharing surprises.

---

# **12. SSR and Hydration FAQ**

---

## **12.1 Can I use `Model.js` during SSR?**

Partially, yes.

These are safe in server-like runtimes:

```js
Doc.from({ id: 1, title: "SSR" });
Doc.make({ title: "Draft" });
doc.toJSON();
doc.isDirty();
```

Network calls need either:

* global `fetch`
* or `static fetcher`

The default Store/cache path may also have browser-oriented behavior depending on the imported store/cache modules.

---

## **12.2 How do I hydrate server-provided model data?**

Use `upsert()` or `from()`.

```html
<script type="application/json" id="__RAWNODE_STATE__">
{
  "doc": {
    "id": 1,
    "slug": "intro",
    "title": "Intro"
  }
}
</script>

<script type="module">
  import { Model } from "/resources/assets/js/reactive/core/Model.js";

  class Doc extends Model {
    static endpoint = "/api/docs";
    static routeKeyName = "slug";
  }

  const state = JSON.parse(
    document.getElementById("__RAWNODE_STATE__").textContent || "{}"
  );

  const doc = Doc.upsert(state.doc);

  console.log(doc.title);
</script>
```

---

## **12.3 Should SSR state include sensitive model fields?**

No.

Hydration payloads are visible to the browser.

Do not embed:

* tokens
* password hashes
* internal admin notes
* private authorization flags
* cross-tenant data

Use explicit public serialization instead:

```js
function publicDocPayload(doc) {
  return {
    id: doc.id(),
    slug: doc.get("slug"),
    title: doc.get("title")
  };
}
```

---

# **13. Security FAQ**

---

## **13.1 Does `Model.js` sanitize HTML?**

No.

`Model.js` does not render HTML and does not sanitize fields.

If you do:

```js
content.innerHTML = doc.body;
```

that is outside `Model.js`.

Safer default:

```js
content.textContent = doc.body;
```

---

## **13.2 Does URL encoding make route keys secure?**

No.

`showUrl()` encodes the key as a path segment, which prevents malformed path construction.

But authorization must still happen on the server.

```js
await Doc.findByRouteKey("private-doc");
```

The frontend can encode that request safely. The backend must decide whether access is allowed.

---

## **13.3 Can model data be persisted?**

Yes, depending on the active cache.

The provided Store’s `models` cache is designed as a dedicated model cache and can persist/broadcast raw model data.

So avoid putting secrets in ordinary model attributes unless persistence is acceptable.

For sensitive models, use a non-persistent cache override.

---

# **14. Testing FAQ**

---

## **14.1 How do I test models without real HTTP?**

Use a custom `fetcher`.

```js
class TestDoc extends Model {
  static endpoint = "/api/docs";

  static fetcher = async (method, url, opts = {}) => {
    if (method === "GET" && url === "/api/docs/1") {
      return { id: 1, title: "Test" };
    }

    if (method === "PUT") {
      return { ...opts.body, id: 1 };
    }

    return null;
  };
}
```

---

## **14.2 How do I avoid shared cache state in tests?**

Use a memory cache per test model.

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

class TestDoc extends Model {
  static endpoint = "/api/docs";
  static cache = createMemoryCache();
}
```

---

## **14.3 What should I reset between tests?**

Reset identity maps:

```js
TestDoc.clearIdentityMap();
```

Clear cache if your cache supports it:

```js
TestDoc.getCache().clear?.();
```

If your tests register event listeners, remove them:

```js
TestDoc.off("saved", handler);
```

or shadow/reset the event map in test-only setup:

```js
TestDoc._events = new Map();
```

---

# **15. Design Decision FAQ**

---

## **15.1 Why does the module use static configuration instead of constructor options?**

Because a model subclass represents a stable resource contract.

This is clean:

```js
class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}
```

Every `Doc` instance now shares the same:

* endpoint
* primary key policy
* route key policy
* cache behavior
* fetcher behavior
* identity behavior

That is easier to reason about than passing those settings into every instance.

---

## **15.2 Why are raw objects cached instead of instances?**

Because raw objects are better for persistence and sync.

Live instances contain:

* methods
* proxy behavior
* runtime-only state
* `_attrs`
* `_original`
* event/identity relationships

Those should stay in memory.

Raw data should go into cache.

---

## **15.3 Why does `findByRouteKey()` fall back to `find(routeValue)`?**

Because many APIs accept the route key directly in the item URL:

```txt
/api/docs/intro-to-rawnode
```

So this default is useful:

```js
await Doc.findByRouteKey("intro-to-rawnode");
```

If your API does not follow that pattern, override `showUrl()`.

---

## **15.4 Why is dirty preservation enabled by default?**

Because many frontend model instances are used in forms.

If the cache receives fresh data while a user is editing locally, blindly overwriting the dirty field can destroy unsaved work.

Default dirty preservation avoids that.

For server-authoritative models, disable it:

```js
Doc.identity({
  enabled: true,
  subscribe: true,
  preserveDirty: false
});
```

---

# **16. Quick Decision Table**

| Question                                 | Recommended Answer                                        |
| ---------------------------------------- | --------------------------------------------------------- |
| Need a simple CRUD model?                | Define `static endpoint`                                  |
| Need slug URLs?                          | Set `static routeKeyName = "slug"`                        |
| API item URL is custom?                  | Override `showUrl()`                                      |
| Need auth/CSRF headers everywhere?       | Create a shared base model with `fetcher`                 |
| Need fresh data no matter what?          | Use `find(id, { force: true })` or `refresh()`            |
| Need local cache update without network? | Use `commit()`                                            |
| Need remote persistence?                 | Use `save()`                                              |
| Need route param resolution?             | Use `bindParam()` with a compatible Store                 |
| Need isolated instances?                 | Use `identity(false)` or `from(raw, { identity: false })` |
| Dirty state is weird?                    | Check for top-level objects, arrays, or Dates             |
| Sensitive data?                          | Sanitize payloads or use a non-persistent cache           |
| Testing?                                 | Override `fetcher`, use memory cache, clear identity      |

---

# **17. Summary**

The most common questions about `Model.js` all come back to the same core design:

```txt
raw cache data + live model instances + optional identity map
```

Once that is clear, the rest becomes predictable:

* `upsert()` writes raw data
* `from()` creates or reuses instances
* `find()` is cache-first and de-duplicated
* `list()` upserts collections
* `save()` sends the current JSON payload
* `commit()` only updates local cache state
* `rollback()` restores the dirty baseline
* `routeKeyName` controls public route identity
* `bindParam()` integrates with Store without caching live model instances
* `fetcher` gives total transport control

The strongest production pattern is to define a shared base model, then keep each resource subclass small and explicit:

```js
class ApiModel extends Model {
  static cachePrefix = "app";
  static cacheTtlMs = 60_000;
}

class Doc extends ApiModel {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}
```

Chapter 12 will provide the **Reference Appendix**, including glossary, event names, lifecycle snapshots, state-shape diagrams, cache-key formats, option cheat sheets, and final quality-gate checklist.

---

Reply: **“Begin Chapter 12”** to continue.

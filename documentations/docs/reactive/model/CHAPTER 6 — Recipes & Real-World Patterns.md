# **RawNode Reactive — `core/Model.js` Documentation**

## **CHAPTER 6 — Recipes & Real-World Patterns**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter turns the raw API into practical usage patterns.

Everything here is built from confirmed behavior in `Model.js` and, where needed, the provided `Store.js`. No recipe invents unsupported APIs. When another module is referenced, it is used only as an integration point and kept minimal.

Each recipe includes:

1. the scenario
2. copy/paste-ready code
3. why it works
4. gotchas and best practices

> **Note**
> These recipes are intentionally progressive. The early ones are small and foundational. The later ones combine identity mapping, routing, caching, and transport customization into production-friendly patterns.

---

# **2. Recipe 1 — Minimal Numeric-ID CRUD Model**

## **Scenario**

You have a plain JSON resource where records are identified by `id`, routes also use `id`, and you want the simplest possible subclass.

---

## **Code**

```js
import { Model } from "./Model.js";

class Post extends Model {
  static endpoint = "/api/posts";
}

async function demo() {
  // Create
  const post = Post.make({
    title: "Hello RawNode",
    body: "First post"
  });

  await post.save(); // POST /api/posts

  // Read
  const loaded = await Post.find(post.id());

  // Update
  loaded.title = "Hello RawNode Updated";
  await loaded.save(); // PUT /api/posts/<id>

  // Delete
  const deleted = await loaded.delete(); // DELETE /api/posts/<id>
  console.log("Deleted:", deleted);
}

demo().catch(console.error);
```

---

## **Why it works**

This is the natural default path for `Model.js`:

* `primaryKey` defaults to `"id"`
* `routeKeyName` falls back to `primaryKey`
* `save()` uses `POST` when `exists === false`
* `save()` uses `PUT` when `exists === true`
* `delete()` uses `showUrl(getRouteKey())`, which is the same as the ID here

So the single required piece is:

```js
static endpoint = "/api/posts";
```

---

## **Gotchas**

### **1. `make()` does not guarantee `exists === false` if you include an ID**

This is fine:

```js
const post = Post.make({ title: "Draft" });
```

This is different:

```js
const post = Post.make({ id: 1, title: "Already identified" });
console.log(post.exists); // true
```

### **2. Property access depends on proxy mode**

By default:

```js
post.title = "Updated";
```

works because `useProxy = true`.

---

## **Best practices**

* use this pattern for ordinary CRUD resources
* keep the top-level payload flat and JSON-like
* let `id` remain the canonical primary key unless the backend truly uses something else

---

# **3. Recipe 2 — Slug-Routed Content Model**

## **Scenario**

Your API stores records by internal `id`, but public routes and reverse routing should use a slug.

Typical examples:

* docs
* articles
* products
* pages

---

## **Code**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

async function demo() {
  const doc = Doc.make({
    title: "Intro to RawNode",
    slug: "intro-to-rawnode"
  });

  await doc.save(); // POST /api/docs

  console.log(doc.id());         // internal primary key from server response
  console.log(doc.routeKey());   // "intro-to-rawnode"
  console.log(doc.toRouteKey()); // "intro-to-rawnode"

  const sameDoc = await Doc.findByRouteKey("intro-to-rawnode");
  console.log(sameDoc.title);
}

demo().catch(console.error);
```

---

## **Why it works**

With:

```js
static routeKeyName = "slug";
```

the model changes behavior in several places:

* `routeKey()` reads `slug`
* `getRouteKey()` prefers `slug`, then falls back to `id`
* `toRouteKey()` returns that same route value
* `upsert()` stores a route-key → id cache entry when `slug` exists
* `findByRouteKey()` can reuse that mapping before falling back to a request

---

## **Gotchas**

### **1. Existing-record URLs now use the slug**

For an existing record, `save()` and `delete()` use:

```js
showUrl(getRouteKey())
```

So if the current slug is `"intro-to-rawnode"`, update/delete goes to:

```txt
/api/docs/intro-to-rawnode
```

### **2. Mutating the slug changes the request URL**

This is supported:

```js
doc.slug = "renamed-doc";
await doc.save();
```

But the target URL also changes.

### **3. Your backend must accept slug-based show/update/delete URLs**

If it does not, override `showUrl()`.

---

## **Best practices**

* use `routeKeyName = "slug"` only when the backend truly supports slug item routes
* keep `primaryKey = "id"` for canonical internal identity
* use `findByRouteKey()` when your route values come from slugs

---

# **4. Recipe 3 — Editable Form with Dirty Tracking, Save, and Rollback**

## **Scenario**

You load a model into a form, let the user edit it locally, then either save or cancel.

This is one of the strongest native use cases for `Model.js`.

---

## **Code**

```js
import { Model } from "./Model.js";

class Profile extends Model {
  static endpoint = "/api/profile";
}

async function demo() {
  const profile = await Profile.find(1);

  profile.name = "Updated Name";
  profile.bio = "New bio text";

  console.log(profile.isDirty());     // true
  console.log(profile.dirtyKeys());   // ["name", "bio"] (order may vary)

  // User cancels
  profile.rollback();

  console.log(profile.isDirty());     // false

  // Edit again
  profile.name = "Final Name";
  await profile.save();

  console.log(profile.isDirty());     // false after save
}

demo().catch(console.error);
```

---

## **Why it works**

`Model.js` keeps two snapshots:

* `_attrs` → current working values
* `_original` → baseline snapshot

The form edits mutate `_attrs`.

Then:

* `isDirty()` compares serialized `_attrs` to `_original`
* `dirtyKeys()` lists changed top-level fields
* `rollback()` restores `_attrs` from `_original`
* `save()` replaces both `_attrs` and `_original` with the saved canonical data

---

## **Gotchas**

### **1. Dirty tracking is shallow**

Top-level primitives behave best.

These work well:

* strings
* numbers
* booleans
* `null`

These can be tricky:

* arrays
* nested objects
* top-level `Date` values

### **2. `rollback()` does not undo `exists`**

It restores attributes only.

---

## **Best practices**

* use flat, JSON-like top-level fields for forms
* use `dirtyKeys()` for UI hints like “Unsaved changes”
* treat `rollback()` as a field-state reset, not a full object reset

---

# **5. Recipe 4 — Optimistic Local Commit Before Remote Save**

## **Scenario**

You want local UI state and cache readers to reflect an edit immediately, even before the server round-trip completes.

This is a good fit for `commit()`.

---

## **Code**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
}

async function demo() {
  const doc = await Doc.find(1);

  // Local edit
  doc.title = "Optimistic Title";

  // Write current state into cache immediately
  doc.commit({ ttlMs: 30_000 });

  console.log(doc.isDirty()); // false

  // Later, persist remotely
  await doc.save();

  console.log(doc.title);     // canonical server state after save
}

demo().catch(console.error);
```

---

## **Why it works**

`commit()` is a local persistence helper:

* it serializes the current model with `toJSON()`
* it writes that raw snapshot into cache using `upsert()`
* it resets `_original`
* it marks `exists = true`

That means cache readers and identity-mapped instances can see the optimistic state immediately.

---

## **Gotchas**

### **1. `commit()` is not `save()`**

It does **not** send a request.

### **2. `commit()` does nothing without an ID**

If `id()` is null/undefined, the method returns early.

### **3. Your optimistic state may still differ from the final server response**

After `save()`, server data wins.

---

## **Best practices**

* use `commit()` only when local cache coherence matters before the request finishes
* follow optimistic commit with a real `save()` or later `refresh()`
* avoid optimistic writes for high-risk destructive actions unless your UX clearly supports reconciliation

---

# **6. Recipe 5 — Route Param Binding with Store Integration**

## **Scenario**

You want route parameters such as `:slug` to resolve into model instances via the Store’s param system, while still keeping the raw cache separate from live model instances.

This recipe uses the provided `Store.js`.

---

## **Code**

```js
import { Model } from "./Model.js";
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

async function demo() {
  // Resolve an incoming route value into a model instance
  const doc = await store.resolveParam("doc", "intro-to-rawnode");

  console.log(doc.title);

  // Reverse-serialize a model back to a route-safe value
  console.log(store.serializeParam("slug", doc));
  // -> "intro-to-rawnode"
}

demo().catch(console.error);
```

---

## **Why it works**

`bindParam()` registers a Store param resolver that:

* loads via `findByRouteKey(raw, { ttlMs })`
* uses a route-field alias like `"slug"`
* forwards `where` constraints to `Store.param(...)`
* provides a reverse serializer based on:

  * `toRouteKey()`
  * `getRouteKey()`
  * route field / route key / primary key fallback

Most importantly, it passes:

```js
cache: "none"
```

to Store param registration so Store-level param caching does not persist live model instances.

---

## **Gotchas**

### **1. `bindParam()` requires `store.param(...)`**

If your configured store does not implement it, `bindParam()` throws.

### **2. This recipe assumes the provided Store contract**

`resolveParam()` and `serializeParam()` come from `Store.js`, not `Model.js`.

### **3. `bindParam()` computes one route field string**

It is not a full multi-alias DSL.

---

## **Best practices**

* bind params for route-facing models such as docs, pages, products, and posts
* use `where` to reject obviously invalid route values early
* pair `routeKeyName` and `bindParam()` so incoming and outgoing routing agree

---

# **7. Recipe 6 — Abortable Forced Refresh**

## **Scenario**

A page can re-fetch the current model on demand, but you also want the request to be cancellable if the user navigates away or clicks again quickly.

---

## **Code**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

async function demo() {
  const doc = await Doc.findByRouteKey("intro-to-rawnode");

  const controller = new AbortController();

  try {
    await doc.refresh({
      signal: controller.signal
    });
  } catch (err) {
    console.error("Refresh failed or was aborted:", err);
  }

  // elsewhere:
  // controller.abort();
}

demo().catch(console.error);
```

---

## **Why it works**

`refresh(opts)` forwards options into:

```js
this.constructor.findByRouteKey(this.getRouteKey(), { force: true, ...opts })
```

That means:

* refresh defaults to a forced fetch path
* the `AbortSignal` is passed down into `request()`
* the built-in request path passes the signal into `fetch()`

---

## **Gotchas**

### **1. `refresh()` assumes the record has a usable route key**

If neither route key nor primary key is present, the URL may collapse into an invalid item path.

### **2. You can override force**

This works:

```js
await doc.refresh({ force: false });
```

because the caller’s spread comes last.

### **3. Abort behavior depends on the transport**

The built-in `fetch()` path supports it naturally. A custom `fetcher` must honor `opts.signal` for the same behavior.

---

## **Best practices**

* use `refresh()` for “Reload this record” UX
* pass `signal` in navigation-heavy screens
* keep route keys stable while refresh flows are active

---

# **8. Recipe 7 — Reactive Reads with `select()`**

## **Scenario**

You want other parts of your app to reactively read the current cached value of a record as a model instance instead of raw JSON.

The exact reactive runtime depends on your cache implementation, but `Model.select()` already adapts the result to return model instances.

---

## **Code**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
}

async function demo() {
  // Seed cache
  Doc.upsert({ id: 1, title: "Initial Title" });

  const selectedDoc = Doc.select(1);

  console.log(selectedDoc()?.title); // "Initial Title"

  // Update cache through model APIs
  Doc.upsert({ id: 1, title: "Updated Title" });

  console.log(selectedDoc()?.title); // "Updated Title"
}

demo().catch(console.error);
```

---

## **Why it works**

`select(id)` does not return the raw cache selector directly. It wraps it so that each read becomes:

* raw cache value → `Model.from(raw)` → model instance or `null`

That means your reactive reads stay model-shaped.

---

## **Gotchas**

### **1. `select()` depends on the active cache implementing `select()`**

This is a cache contract requirement, not something `Model.js` emulates for you.

### **2. The returned function is only as reactive as the cache implementation**

`Model.js` adapts the value shape, not the subscription mechanics.

### **3. Identity mode still matters**

With identity enabled, repeated reads for the same key will usually resolve to the same live instance.

---

## **Best practices**

* use `select()` when you want reactive UI reads without manually re-wrapping raw cache payloads
* keep identity enabled for stable object references across reads
* treat `select()` as a model-friendly adapter over cache reactivity, not as a standalone reactive engine

---

# **9. Recipe 8 — Shared Base API Model**

## **Scenario**

Your app has many resources, and you want one shared place for:

* cache naming
* TTL policy
* identity defaults
* transport behavior

A shared base subclass is the cleanest pattern.

---

## **Code**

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
    const isForm = typeof FormData !== "undefined" && body instanceof FormData;

    if (body != null && !isForm) {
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

    const ct = (res.headers.get("content-type") || "").toLowerCase();
    const payload = ct.includes("application/json")
      ? await res.json().catch(() => null)
      : await res.text().catch(() => null);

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

async function demo() {
  const doc = await Doc.findByRouteKey("intro-to-rawnode");
  const users = await User.list({ page: 1 });

  console.log(doc.title);
  console.log(users.length);
}

demo().catch(console.error);
```

---

## **Why it works**

Identity config is inherited as copied subclass config the first time each subclass initializes identity state, and normal static inheritance handles the rest:

* `cachePrefix`
* `cacheTtlMs`
* `fetcher`

That gives you one consistent application model layer.

---

## **Gotchas**

### **1. Shared transport means shared assumptions**

If one resource needs radically different parsing or auth behavior, you may need to override `fetcher` again at the subclass level.

### **2. Base-level route assumptions should stay minimal**

Do not put `routeKeyName = "slug"` on a base class unless every child actually uses slug routing.

### **3. A shared base does not isolate event registries for you**

Be disciplined about lifecycle listeners.

---

## **Best practices**

* centralize transport and cache defaults in a base model
* keep resource-specific identity fields at the leaf subclass
* use this pattern in medium and large apps to avoid repeating low-level setup

---

# **10. Recipe 9 — Custom `showUrl()` for APIs That Do Not Use Simple Item Paths**

## **Scenario**

Your backend does not treat the route value as a plain `/resource/<key>` item path.

For example, maybe it expects:

* `/api/docs/by-slug/<slug>`
* `/api/content/show/<id>`
* `/api/v2/docs/<slug>/detail`

Because `findByRouteKey()` falls back to `find(routeValue, opts)`, overriding `showUrl()` is the correct extension point.

---

## **Code**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";

  static showUrl(key) {
    return `/api/docs/by-slug/${encodeURIComponent(String(key ?? ""))}`;
  }
}

async function demo() {
  const doc = await Doc.findByRouteKey("intro-to-rawnode");
  console.log(doc.title);

  doc.title = "Updated";
  await doc.save();   // PUT /api/docs/by-slug/intro-to-rawnode

  await doc.delete(); // DELETE /api/docs/by-slug/intro-to-rawnode
}

demo().catch(console.error);
```

---

## **Why it works**

`Model.js` consistently routes single-record URLs through `showUrl(key)`:

* `find()`
* `findByRouteKey()` fallback
* existing-record `save()`
* `delete()`

So overriding one method re-shapes the full single-record transport path.

---

## **Gotchas**

### **1. Use safe encoding**

The built-in method already encodes the path segment. Your override should do the same.

### **2. Keep the logic consistent across route keys and saves**

If `findByRouteKey()` uses a custom show URL, existing-record `save()` and `delete()` will too.

### **3. `indexUrl()` still drives collection endpoints**

This recipe changes item URLs, not list/create URLs.

---

## **Best practices**

* override `showUrl()` when the API’s item path pattern differs from the built-in default
* keep `indexUrl()` collection-friendly
* document the custom route behavior in your app model layer so it stays obvious to future maintainers

---

# **11. Recipe 10 — Event Hooks for Save/Delete Lifecycles**

## **Scenario**

You want analytics, audit logging, derived field updates, or side effects around persistence without wrapping every call site manually.

Use model lifecycle events.

---

## **Code**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
}

function onSaving(doc) {
  if (!doc.get("slug") && doc.get("title")) {
    doc.set(
      "slug",
      String(doc.get("title"))
        .toLowerCase()
        .trim()
        .replace(/\s+/g, "-")
    );
  }
}

function onSaved(doc, response) {
  console.log("Saved doc:", doc.id(), response);
}

function onDeleted(doc) {
  console.log("Deleted doc:", doc.id());
}

Doc.on("saving", onSaving);
Doc.on("saved", onSaved);
Doc.on("deleted", onDeleted);

async function demo() {
  const doc = Doc.make({ title: "My New Document" });

  await doc.save();
  await doc.delete();

  Doc.off("saving", onSaving);
  Doc.off("saved", onSaved);
  Doc.off("deleted", onDeleted);
}

demo().catch(console.error);
```

---

## **Why it works**

The file confirms these lifecycle events:

* `saving`
* `saved`
* `deleting`
* `deleted`
* `hydrated`

And `emit()` awaits async handlers, so hooks can perform controlled asynchronous work.

---

## **Gotchas**

### **1. Handlers should stay deterministic**

A pre-save hook that changes fields unpredictably can make persistence logic hard to reason about.

### **2. Slow handlers slow the lifecycle**

Because `emit()` awaits promise-returning handlers.

### **3. Remove listeners you no longer need**

Especially in test suites or hot-reload contexts.

---

## **Best practices**

* use `saving` for normalization or derived fields
* use `saved` / `deleted` for logging and UI side effects
* keep hooks small and predictable
* unregister listeners in cleanup-heavy environments

---

# **12. Recipe 11 — Identity Tuning for Editable vs Read-Only Models**

## **Scenario**

Not every model should behave the same way.

Some models benefit from one shared live object with dirty protection. Others should behave more like disposable snapshots.

---

## **Code**

```js
import { Model } from "./Model.js";

class EditableDoc extends Model {
  static endpoint = "/api/docs";
}

EditableDoc.identity({
  enabled: true,
  subscribe: true,
  preserveDirty: true
});

class AuditLog extends Model {
  static endpoint = "/api/audit-logs";
  static useProxy = false;
}

AuditLog.identity(false);

async function demo() {
  const a = EditableDoc.from({ id: 1, title: "One" });
  const b = EditableDoc.from({ id: 1, title: "One" });

  console.log(a === b); // true

  const log1 = AuditLog.from({ id: 5, action: "login" });
  const log2 = AuditLog.from({ id: 5, action: "login" });

  console.log(log1 === log2); // false
}

demo().catch(console.error);
```

---

## **Why it works**

Editable records benefit from:

* shared identity
* live cache subscriptions
* dirty-preserving hydration

Read-only or disposable records may prefer:

* no identity reuse
* no cache subscription overhead
* explicit non-proxy access

---

## **Gotchas**

### **1. Identity changes affect runtime behavior immediately**

Be consistent about when and where you call `identity(...)`.

### **2. Disabling identity means duplicate instances can drift**

That is fine for read-only flows, but not great for shared edit surfaces.

### **3. Subscription-heavy models need discipline**

If many distinct records stay alive at once, remember that `subscribe: true` attaches live cache listeners.

---

## **Best practices**

* keep editable content models identity-enabled
* disable identity for disposable log/report/import objects
* use `subscribe: false` as a middle ground when reuse is helpful but auto-hydration is unnecessary

---

# **13. Recipe 12 — Safe Error Handling with `HttpError`**

## **Scenario**

You want clean UI behavior for:

* validation failures
* not found responses
* authorization failures
* server-side messages

---

## **Code**

```js
import { Model, HttpError } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
}

async function demo() {
  const doc = Doc.make({
    title: ""
  });

  try {
    await doc.save();
  } catch (err) {
    if (err instanceof HttpError) {
      console.log("Status:", err.status);
      console.log("Payload:", err.payload);

      if (err.status === 422 && err.payload?.errors) {
        doc.errors = err.payload.errors;
      }
    } else {
      throw err;
    }
  }
}

demo().catch(console.error);
```

---

## **Why it works**

The built-in `request()` path throws:

```js
new HttpError(status, message, payload)
```

for non-OK responses.

That means the model layer gives you:

* status code
* parsed response payload
* a useful message

without forcing you to scrape error text out of plain `Error` objects.

---

## **Gotchas**

### **1. This behavior depends on the built-in request path or an equivalent custom fetcher**

If you override `fetcher`, preserve structured errors intentionally.

### **2. `errors` is just an object field**

`Model.js` initializes it, but does not populate it automatically.

### **3. Not every backend returns `{ message, errors }`**

Handle payload shape according to your real API.

---

## **Best practices**

* catch `HttpError` at controller/UI boundaries
* map validation payloads into `model.errors` if that matches your app style
* keep transport error normalization consistent across all models

---

# **14. Pattern Selection Guide**

Sometimes the hard part is not the code. It is choosing the right pattern.

| Situation                                    | Recommended Recipe |
| -------------------------------------------- | ------------------ |
| Plain JSON CRUD resource                     | Recipe 1           |
| Slug-based content routes                    | Recipe 2           |
| Editable form with cancel/reset              | Recipe 3           |
| Optimistic local cache-first UX              | Recipe 4           |
| Router/store parameter resolution            | Recipe 5           |
| Manual forced reload with cancellation       | Recipe 6           |
| Reactive cache-backed UI reads               | Recipe 7           |
| Shared application model base class          | Recipe 8           |
| API with nonstandard item URLs               | Recipe 9           |
| Cross-cutting save/delete side effects       | Recipe 10          |
| Different identity strategies per model type | Recipe 11          |
| Structured request failure handling          | Recipe 12          |

---

# **15. Common Mistakes Across Recipes**

## **Mistake 1 — treating `commit()` like `save()`**

`commit()` is local. `save()` is remote.

## **Mistake 2 — using nested top-level structures in edit-heavy models**

Shallow dirty tracking makes that much harder to reason about.

## **Mistake 3 — enabling slug routing without slug-compatible item URLs**

If your backend does not support it, override `showUrl()`.

## **Mistake 4 — assuming returned `this` is always the Proxy**

In proxy mode, it is safer to keep using the original variable.

## **Mistake 5 — forgetting that route-key mappings can outlive deleted records**

Plan cache invalidation and TTL accordingly.

---

# **16. Summary**

These recipes show the real personality of `Model.js`.

It is not just a CRUD helper. It is a carefully layered model system that supports:

* plain endpoint-backed records
* route-aware content models
* edit/rollback workflows
* optimistic local cache writes
* Store-based route parameter binding
* reactive cache-backed reads
* shared base model architecture
* custom transport rules
* lifecycle hooks
* structured HTTP failure handling

The most important takeaway is this:

> **`Model.js` works best when you let one model subclass describe one stable resource contract.**

That means:

* one clear endpoint
* one clear primary key
* one clear route key policy
* one clear cache/identity strategy

Chapter 7 will move into **performance characteristics and optimization guidance**, including hot paths, cache behavior, identity-map costs, dirty-tracking tradeoffs, and when to disable or narrow features for scale.

---

Reply: **“Begin Chapter 7”** to continue.

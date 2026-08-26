# **RawNode Reactive — `core/Model.js` Documentation**

## **CHAPTER 18 — Final Implementation Examples Pack**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

This chapter provides a final pack of **copy/paste-ready implementation examples** for `resources/assets/js/reactive/core/Model.js`.

The examples are intentionally practical. They show how to use the real module API in complete application patterns:

* model subclassing
* shared base models
* mock fetchers
* CRUD flows
* slug-routed records
* Store param binding
* edit forms
* optimistic cache commits
* reactive selectors
* custom caches
* testing setups
* logout/session cleanup
* error handling
* safe serialization

The examples are grounded in the confirmed `Model.js` public surface: `HttpError`, `Model`, `ModelQuery`, static model configuration, cache-first loading, raw-object caching, identity mapping, dirty tracking, route-key helpers, lifecycle events, `fetcher`, and `bindParam()`. 

> **Note**
> These examples avoid undocumented APIs. When an example uses `store.resolveParam()` or `store.serializeParam()`, that behavior comes from the provided `Store.js`, not from `Model.js` itself. The Store module provides model-like param transforms through `store.param(...)`, `resolveParam(...)`, and `serializeParam(...)`. 

---

# **2. Example Pack Overview**

| Example | Pattern                             | Main APIs                                                 |
| ------- | ----------------------------------- | --------------------------------------------------------- |
| 1       | Minimal CRUD model                  | `endpoint`, `find`, `save`, `delete`                      |
| 2       | Shared API base model               | `fetcher`, `HttpError`, inherited config                  |
| 3       | Mock backend model                  | `fetcher`, `find`, `list`, `save`, `delete`               |
| 4       | Slug-routed document model          | `routeKeyName`, `findByRouteKey`, `toRouteKey`            |
| 5       | Store param binding                 | `bindParam`, `store.resolveParam`, `store.serializeParam` |
| 6       | Edit form with rollback             | proxy attrs, `isDirty`, `dirtyKeys`, `rollback`, `save`   |
| 7       | Optimistic cache update             | `commit`, `save`, `refresh`                               |
| 8       | Reactive cached selector            | `select`, cache-backed reads                              |
| 9       | Sensitive model with volatile cache | `static cache`, `identity`, `useProxy`                    |
| 10      | Lifecycle event hooks               | `on`, `off`, `saving`, `saved`, `deleted`                 |
| 11      | Testing setup                       | custom cache, custom fetcher, identity reset              |
| 12      | Logout/session cleanup              | `clearIdentityMap`, cache clearing                        |
| 13      | Safe payload allowlisting           | overriding `toJSON()`                                     |
| 14      | Custom item URL model               | overriding `showUrl()`                                    |
| 15      | Abortable request flow              | `AbortController`, `signal`                               |

---

# **3. Example 1 — Minimal CRUD Model**

## **Scenario**

You have a normal JSON API where records are identified by `id`.

Endpoint shape:

```txt
GET    /api/posts/1
GET    /api/posts
POST   /api/posts
PUT    /api/posts/1
DELETE /api/posts/1
```

---

## **Code**

```js
import { Model } from "./Model.js";

class Post extends Model {
  static endpoint = "/api/posts";
}

async function run() {
  // Create
  const post = Post.make({
    title: "Hello RawNode",
    body: "This is my first post."
  });

  await post.save();

  console.log("Created:", post.id(), post.title);

  // Read
  const loaded = await Post.find(post.id());

  console.log("Loaded:", loaded.toJSON());

  // Update
  loaded.title = "Updated title";

  if (loaded.isDirty()) {
    console.log("Changed fields:", loaded.dirtyKeys());
    await loaded.save();
  }

  // Delete
  const ok = await loaded.delete();

  console.log("Deleted:", ok);
}

run().catch(console.error);
```

---

## **Why this works**

`Post` inherits the defaults:

```js
primaryKey = "id";
routeKeyName = null; // falls back to "id"
useProxy = true;
```

So `loaded.title = "Updated title"` writes into the model’s attribute bag through proxy access. `save()` sends `POST` for new models and `PUT` for existing models. `delete()` returns `false` if the model is not existing, and `true` after successful deletion. 

---

## **Gotchas**

* The server should return a single saved record after `save()`.
* `delete()` does not wipe attributes; it sets `exists = false`.
* `commit()` is not used here because this is a remote persistence flow.

---

# **4. Example 2 — Shared Production `ApiModel` Base**

## **Scenario**

Your app has many models and you want one shared transport policy.

This is the recommended production pattern for:

* auth headers
* CSRF headers
* JSON parsing
* `HttpError` behavior
* same-origin credentials
* request cancellation

---

## **Code**

```js
import { Model, HttpError } from "./Model.js";

export class ApiModel extends Model {
  static cachePrefix = "app";
  static cacheTtlMs = 60_000;

  static csrfToken() {
    if (typeof document === "undefined") return "";

    return document
      .querySelector('meta[name="csrf-token"]')
      ?.getAttribute("content") || "";
  }

  static fetcher = async function fetcher(method, url, opts = {}) {
    const headers = {
      "Accept": "application/json",
      ...(opts.headers || {})
    };

    const csrf = this.csrfToken();
    if (csrf) headers["X-CSRF-Token"] = csrf;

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
      const message =
        payload && typeof payload === "object" && payload.message
          ? payload.message
          : res.statusText;

      throw new HttpError(res.status, message, payload);
    }

    return payload;
  };
}

ApiModel.identity({
  enabled: true,
  subscribe: true,
  preserveDirty: true
});

export class Doc extends ApiModel {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

export class User extends ApiModel {
  static endpoint = "/api/users";
}
```

---

## **Usage**

```js
const doc = await Doc.findByRouteKey("intro-to-rawnode");

doc.title = "Updated";

await doc.save();

const users = await User.list({ page: 1, limit: 20 });
```

---

## **Why this works**

`Model.request()` delegates completely to `static fetcher` when one is provided. That means the custom fetcher becomes responsible for body serialization, parsing, credentials, abort signals, and error conversion. This base model recreates the important built-in behavior while adding app-level CSRF support. 

---

## **Gotchas**

* A custom `fetcher` bypasses built-in `request()` behavior.
* Use `function fetcher(...)` instead of an arrow function if you want `this.csrfToken()` to refer to the model class.
* The CSRF header name is app-specific.

---

# **5. Example 3 — Fully Runnable Mock Backend Model**

## **Scenario**

You want a complete local demo without a real server.

This example uses `static fetcher` as an in-memory fake backend.

---

## **Code**

```js
import { Model, HttpError } from "./Model.js";

const db = new Map([
  [1, { id: 1, slug: "intro", title: "Intro", status: "published" }],
  [2, { id: 2, slug: "draft", title: "Draft", status: "draft" }]
]);

let nextId = 3;

function jsonResponse(value) {
  // Simulate a normal API envelope.
  return { data: value };
}

class MockDoc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";

  static fetcher = async (method, url, opts = {}) => {
    const u = new URL(url, "http://local.test");
    const parts = u.pathname.split("/").filter(Boolean);
    const key = parts[parts.length - 1];

    if (method === "GET" && u.pathname === "/api/docs") {
      const status = u.searchParams.get("status");

      let rows = Array.from(db.values());

      if (status) {
        rows = rows.filter((row) => row.status === status);
      }

      return jsonResponse(rows);
    }

    if (method === "GET") {
      const found = Array.from(db.values()).find((row) => {
        return String(row.id) === key || row.slug === key;
      });

      if (!found) {
        throw new HttpError(404, "Document not found", {
          message: "Document not found"
        });
      }

      return jsonResponse(found);
    }

    if (method === "POST") {
      const created = {
        ...opts.body,
        id: nextId++
      };

      db.set(created.id, created);

      return jsonResponse(created);
    }

    if (method === "PUT" || method === "PATCH") {
      const existing = Array.from(db.values()).find((row) => {
        return String(row.id) === key || row.slug === key;
      });

      if (!existing) {
        throw new HttpError(404, "Document not found", {
          message: "Document not found"
        });
      }

      const updated = {
        ...existing,
        ...opts.body,
        id: existing.id
      };

      db.set(updated.id, updated);

      return jsonResponse(updated);
    }

    if (method === "DELETE") {
      const existing = Array.from(db.values()).find((row) => {
        return String(row.id) === key || row.slug === key;
      });

      if (!existing) {
        throw new HttpError(404, "Document not found", {
          message: "Document not found"
        });
      }

      db.delete(existing.id);

      return null;
    }

    throw new HttpError(405, "Method not allowed", {
      message: "Method not allowed"
    });
  };
}

async function demo() {
  const docs = await MockDoc.list({ status: "published" });

  console.log("Published:", docs.map((doc) => doc.title));

  const intro = await MockDoc.findByRouteKey("intro");

  intro.title = "Updated Intro";

  await intro.save();

  console.log("Saved:", intro.toJSON());

  const created = MockDoc.make({
    slug: "new-doc",
    title: "New Doc",
    status: "draft"
  });

  await created.save();

  console.log("Created:", created.toJSON());

  await created.delete();

  console.log("Deleted new doc:", created.exists === false);
}

demo().catch(console.error);
```

---

## **Why this works**

The fake `fetcher` returns payloads shaped like `{ data: ... }`, which `Model._ingestPayload()` recognizes. The model still uses real `Model` behavior: `list()`, `findByRouteKey()`, `save()`, `delete()`, `upsert()`, route-key mapping, identity reuse, and dirty tracking. 

---

## **Gotchas**

* The mock fetcher is a demo transport, not part of `Model.js`.
* Real APIs should still validate authorization and payloads server-side.
* Since `routeKeyName = "slug"`, existing `save()` and `delete()` use the slug when available.

---

# **6. Example 4 — Slug-Routed Docs with Custom Item URL**

## **Scenario**

Your backend uses a custom slug route:

```txt
GET /api/docs/by-slug/:slug
PUT /api/docs/by-slug/:slug
```

not:

```txt
GET /api/docs/:slug
```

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

async function show() {
  const doc = await Doc.findByRouteKey("intro-to-rawnode");

  console.log(doc.title);

  doc.title = "Updated";

  await doc.save();
}
```

---

## **Why this works**

`find()`, `findByRouteKey()` fallback, existing-record `save()`, `refresh()`, and `delete()` all rely on `showUrl(key)` for item URLs. Overriding `showUrl()` reshapes the item URL strategy for the subclass. 

---

## **Gotchas**

* `indexUrl()` is still used for list/create.
* Always encode dynamic path values in custom `showUrl()`.
* If the backend updates by ID but reads by slug, pass a custom `url` to `save()` or design a separate method in your subclass.

---

# **7. Example 5 — Store Param Binding for Route Models**

## **Scenario**

You want route params like `:slug` to resolve to model instances.

The Store provides param registration and resolution. `Model.bindParam()` uses that Store surface while keeping model cache entries raw. 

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

async function routeHandler(params) {
  const doc = await store.resolveParam("doc", params.slug);

  return {
    doc,
    title: doc.get("title", "Untitled")
  };
}

async function demo() {
  const ctx = await routeHandler({
    slug: "intro-to-rawnode"
  });

  console.log(ctx.title);

  console.log(store.serializeParam("slug", ctx.doc));
}
```

---

## **Why this works**

`bindParam()` calls `store.param(...)` with a loader that resolves via `findByRouteKey(raw, { ttlMs })`. It also registers a reverse `key(...)` function that can serialize model-like objects back to route keys. 

---

## **Gotchas**

* `bindParam()` throws if the active Store has no `param(...)`.
* `where` constraints are helpful but not authorization.
* Store param binding is optional; you can always call `Doc.findByRouteKey(slug)` directly.

---

# **8. Example 6 — Edit Form Controller with Rollback**

## **Scenario**

You have a form that edits one model. The user can save or cancel.

---

## **HTML**

```html
<form id="doc-form">
  <label>
    Title
    <input name="title" />
  </label>

  <label>
    Slug
    <input name="slug" />
  </label>

  <button type="submit">Save</button>
  <button type="button" id="cancel-edit">Cancel</button>

  <output id="status"></output>
</form>
```

---

## **JavaScript**

```js
import { Model, HttpError } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const form = document.getElementById("doc-form");
const status = document.getElementById("status");
const cancel = document.getElementById("cancel-edit");

const doc = await Doc.findByRouteKey("intro-to-rawnode");

form.elements.title.value = doc.get("title", "");
form.elements.slug.value = doc.get("slug", "");

function readFormIntoModel() {
  doc.fill({
    title: form.elements.title.value,
    slug: form.elements.slug.value
  });
}

function writeModelToForm() {
  form.elements.title.value = doc.get("title", "");
  form.elements.slug.value = doc.get("slug", "");
}

form.addEventListener("input", () => {
  readFormIntoModel();

  status.textContent = doc.isDirty()
    ? `Unsaved changes: ${doc.dirtyKeys().join(", ")}`
    : "No changes";
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  readFormIntoModel();

  try {
    await doc.save();

    status.textContent = "Saved.";
  } catch (err) {
    if (err instanceof HttpError) {
      status.textContent = `Save failed: ${err.message}`;
      doc.errors = err.payload?.errors || {};
    } else {
      throw err;
    }
  }
});

cancel.addEventListener("click", () => {
  doc.rollback();
  writeModelToForm();

  status.textContent = "Changes discarded.";
});
```

---

## **Why this works**

The model tracks current attributes against `_original`. `fill()` updates attributes, `isDirty()` checks whether anything changed, `dirtyKeys()` lists changed top-level fields, `rollback()` restores `_attrs` from `_original`, and `save()` resets the baseline after successful persistence. 

---

## **Gotchas**

* Dirty tracking is shallow.
* Existing-record `save()` uses `getRouteKey()`, so changing `slug` changes the default save URL.
* If the server expects update-by-ID, pass a custom `url` to `save()`.

---

# **9. Example 7 — Optimistic Cache Commit with Reconciliation**

## **Scenario**

You want a local cache update immediately, then later reconcile with the server.

---

## **Code**

```js
import { Model, HttpError } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
}

async function renameDoc(id, nextTitle) {
  const doc = await Doc.find(id);

  const previous = doc.toJSON();

  doc.title = nextTitle;

  // Local cache checkpoint.
  doc.commit({ ttlMs: 30_000 });

  try {
    await doc.save();

    return doc;
  } catch (err) {
    // Revert local optimistic state if remote save fails.
    doc.fill(previous);
    doc.commit();

    if (err instanceof HttpError) {
      console.error("Save failed:", err.status, err.payload);
    }

    throw err;
  }
}

renameDoc(1, "Optimistic Title").catch(console.error);
```

---

## **Why this works**

`commit()` writes the current serialized state into cache and resets the dirty baseline. `save()` performs remote persistence. If the server rejects the change, the previous snapshot can be filled back in and committed locally. 

---

## **Gotchas**

* `commit()` requires an ID. Without an ID, it returns without writing to cache.
* Optimistic updates are an app policy, not automatic conflict resolution.
* Use `refresh()` after save if you want to force canonical server state.

---

# **10. Example 8 — Reactive Selector for a Detail Widget**

## **Scenario**

You want a widget to read a cached model reactively through the cache selector layer.

`Model.select(id)` adapts the cache selector so the returned getter yields a model instance or `null`.

---

## **Code**

```js
import { Model } from "./Model.js";
import { effect } from "../libs/effect-shim.js";

class Doc extends Model {
  static endpoint = "/api/docs";
}

const titleEl = document.getElementById("doc-title");
const statusEl = document.getElementById("doc-status");

const selectedDoc = Doc.select(1);

effect(() => {
  const doc = selectedDoc();

  titleEl.textContent = doc
    ? doc.get("title", "Untitled")
    : "Loading...";

  statusEl.textContent = doc?.isDirty()
    ? "Unsaved changes"
    : "Clean";
});

// Later, seed or update the cache.
Doc.upsert({
  id: 1,
  title: "Intro to RawNode"
});
```

---

## **Why this works**

The `effect(...)` primitive comes from the effect shim, which exposes reactive helpers such as `signal`, `computed`, `memo`, `effect`, `batch`, `onCleanup`, and `subscribe`.  `Model.select(id)` depends on the active cache’s `select(key)` method and wraps the raw selected value with `Model.from(...)`. 

---

## **Gotchas**

* This is only reactive if the active cache’s `select()` is reactive.
* Read the selector once per effect/render pass.
* `hydrated` listeners can fire during repeated materialization.

---

# **11. Example 9 — Sensitive Model with Volatile Cache**

## **Scenario**

You have data that should not be stored in the default persistent/broadcast model cache.

Use a model-specific memory cache.

---

## **Code**

```js
import { Model } from "./Model.js";

function createMemoryCache() {
  const map = new Map();
  const listeners = new Map();

  function emit(key, evt) {
    const exact = listeners.get(String(key));
    if (exact) {
      for (const fn of exact) fn(evt);
    }

    const all = listeners.get("*");
    if (all) {
      for (const fn of all) fn(evt);
    }
  }

  return {
    get(key) {
      return map.get(String(key));
    },

    set(key, value, meta) {
      const k = String(key);
      map.set(k, value);
      emit(k, { type: "set", key: k, value, meta });
      return value;
    },

    del(key) {
      const k = String(key);
      const ok = map.delete(k);
      emit(k, { type: "delete", key: k });
      return ok;
    },

    has(key) {
      return map.has(String(key));
    },

    select(key) {
      const k = String(key);
      return () => map.get(k);
    },

    subscribe(pattern, fn) {
      const k = String(pattern);
      if (!listeners.has(k)) listeners.set(k, new Set());
      listeners.get(k).add(fn);

      return () => {
        listeners.get(k)?.delete(fn);
      };
    },

    clear() {
      map.clear();
      emit("*", { type: "clear" });
    }
  };
}

class SessionInfo extends Model {
  static endpoint = "/api/session";
  static cache = createMemoryCache();
  static useProxy = false;
}

SessionInfo.identity({
  enabled: true,
  subscribe: false,
  preserveDirty: false
});
```

---

## **Usage**

```js
const session = await SessionInfo.find("current");

console.log(session.get("user_id"));

SessionInfo.clearIdentityMap();
SessionInfo.getCache().clear();
```

---

## **Why this works**

`Model.getCache()` resolves `static cache` before Store caches. That makes a model-specific volatile cache a clean way to isolate sensitive records. 

---

## **Gotchas**

* This memory cache is only a demo implementation.
* `useProxy = false` makes sensitive models more explicit.
* Avoid storing secrets in ordinary persistent model caches.

---

# **12. Example 10 — Lifecycle Hooks for Normalization and Logging**

## **Scenario**

You want consistent behavior around saving and deleting.

Use the class-level event system.

---

## **Code**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";

  // Optional: isolate event registry for this subclass.
  static _events = new Map();
}

function slugify(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeBeforeSave(doc) {
  if (!doc.get("slug") && doc.get("title")) {
    doc.set("slug", slugify(doc.get("title")));
  }
}

function logSaved(doc, response) {
  console.log("Saved doc:", {
    id: doc.id(),
    routeKey: doc.getRouteKey(),
    response
  });
}

function logDeleted(doc) {
  console.log("Deleted doc:", doc.id());
}

Doc.on("saving", normalizeBeforeSave);
Doc.on("saved", logSaved);
Doc.on("deleted", logDeleted);

async function demo() {
  const doc = Doc.make({
    title: "My New Document"
  });

  await doc.save();

  await doc.delete();
}

demo()
  .catch(console.error)
  .finally(() => {
    Doc.off("saving", normalizeBeforeSave);
    Doc.off("saved", logSaved);
    Doc.off("deleted", logDeleted);
  });
```

---

## **Why this works**

`Model.js` emits `saving` before `save()`, `saved` after a successful save, `deleting` before delete, `deleted` after delete, and `hydrated` during `from()`. Event handlers may be async and are awaited by `emit()`, while handler failures are caught and logged. 

---

## **Gotchas**

* Event handlers do not cancel `save()` or `delete()` by returning `false`.
* Keep `hydrated` hooks lightweight because they can run often.
* Shadow `_events` on subclasses if you need strict listener isolation.

---

# **13. Example 11 — Test Harness for a Model**

## **Scenario**

You want deterministic tests without real HTTP, persistent cache, or shared identity state.

---

## **Code**

```js
import { Model, HttpError } from "./Model.js";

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
      return {
        data: {
          id: 1,
          title: "Test Doc"
        }
      };
    }

    if (method === "GET" && url.startsWith("/api/docs?")) {
      return {
        data: [
          { id: 1, title: "Test Doc" },
          { id: 2, title: "Second Doc" }
        ]
      };
    }

    if (method === "POST") {
      return {
        data: {
          ...opts.body,
          id: 99
        }
      };
    }

    if (method === "PUT") {
      return {
        data: {
          ...opts.body
        }
      };
    }

    if (method === "DELETE") {
      return null;
    }

    throw new HttpError(404, "Not found", {
      message: "Not found"
    });
  };
}

async function testFind() {
  const doc = await TestDoc.find(1);

  console.assert(doc.get("title") === "Test Doc");
}

async function testCreate() {
  const doc = TestDoc.make({
    title: "Created"
  });

  await doc.save();

  console.assert(doc.id() === 99);
  console.assert(doc.exists === true);
}

async function testUpdate() {
  const doc = await TestDoc.find(1);

  doc.set("title", "Updated");

  await doc.save();

  console.assert(doc.get("title") === "Updated");
  console.assert(doc.isDirty() === false);
}

async function testDelete() {
  const doc = await TestDoc.find(1);

  const ok = await doc.delete();

  console.assert(ok === true);
  console.assert(doc.exists === false);
}

async function runTests() {
  try {
    await testFind();
    await testCreate();
    await testUpdate();
    await testDelete();

    console.log("All tests passed.");
  } finally {
    TestDoc.clearIdentityMap();
    TestDoc.getCache().clear();
    TestDoc._events = new Map();
  }
}

runTests().catch(console.error);
```

---

## **Why this works**

The test model replaces both external systems:

* cache
* transport

That makes tests deterministic while still exercising real model behavior.

---

## **Gotchas**

* `useProxy = false` makes assertions simpler.
* Reset identity maps between tests.
* Reset event listeners if tests register hooks.

---

# **14. Example 12 — Session Boundary Cleanup**

## **Scenario**

The user logs out, switches account, or changes tenant.

You want to clear model live state and cached data.

---

## **Code**

```js
import { Model } from "./Model.js";
import { store } from "./Store.js";

class User extends Model {
  static endpoint = "/api/users";
}

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

class Project extends Model {
  static endpoint = "/api/projects";
}

async function logout() {
  // Clear live instances.
  User.clearIdentityMap();
  Doc.clearIdentityMap();
  Project.clearIdentityMap();

  // Clear model cache if available.
  store.models?.clear?.();

  // Clear app-level auth state through Store if your app uses it.
  store.logout?.();

  console.log("Model identity maps and model cache cleared.");
}
```

---

## **Why this works**

Identity map state is separate from raw cache state. `clearIdentityMap()` releases live in-memory instances and subscriptions. Clearing `store.models` removes raw cached model records when the configured cache supports `clear()`. The provided Store has a dedicated `models` cache and auth/UI helpers such as `logout()`. 

---

## **Gotchas**

* Clearing `store.models` removes all cached model data, not just one class.
* If you use model-specific caches, clear those too.
* Logout should also clear sensitive server/session state outside `Model.js`.

---

# **15. Example 13 — Safe Payload Allowlisting with `toJSON()`**

## **Scenario**

Your model receives fields that should not be sent back to the server.

Override `toJSON()` to control serialized output.

---

## **Code**

```js
import { Model } from "./Model.js";

class Profile extends Model {
  static endpoint = "/api/profile";

  toJSON() {
    return {
      name: this.get("name"),
      bio: this.get("bio"),
      timezone: this.get("timezone")
    };
  }

  applyForm(input = {}) {
    return this.fill({
      name: input.name,
      bio: input.bio,
      timezone: input.timezone
    });
  }
}

async function saveProfile(formData) {
  const profile = await Profile.find("me");

  profile.applyForm({
    name: formData.get("name"),
    bio: formData.get("bio"),
    timezone: formData.get("timezone")
  });

  await profile.save();

  return profile;
}
```

---

## **Why this works**

`save()` serializes the model using `toJSON()`. Overriding `toJSON()` gives the subclass an explicit payload allowlist. 

---

## **Gotchas**

* `toJSON()` is also used by dirty tracking, `commit()`, `save()`, and `refresh()` copy flows.
* If you omit a field from `toJSON()`, it may not participate in dirty tracking the way you expect.
* Server-side mass-assignment protection is still required.

---

# **16. Example 14 — Collection Query Helper**

## **Scenario**

You want fluent collection query building without inventing a bigger query system.

---

## **Code**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
}

async function loadPublishedPage(page = 1) {
  return await Doc
    .query()
    .where("status", "published")
    .page(page)
    .limit(20)
    .get({
      ttlMs: 60_000
    });
}

async function loadFirstDraft() {
  return await Doc
    .query()
    .where("status", "draft")
    .first();
}

const docs = await loadPublishedPage(2);
const draft = await loadFirstDraft();

console.log(docs.length);
console.log(draft?.get("title"));
```

---

## **Why this works**

`Model.query(params)` returns a `ModelQuery` instance. `where()`, `page()`, and `limit()` mutate its internal params object. `get()` delegates to `Model.list(params, opts)`, and `first()` returns the first row or `null`. 

---

## **Gotchas**

* `ModelQuery` is not a full ORM query builder.
* It only builds query params for `list()`.
* `list()` does not de-duplicate concurrent requests.

---

# **17. Example 15 — Abortable Find, List, and Save**

## **Scenario**

A user navigates away while a request is still running.

You want cancellation support.

---

## **Code**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
}

async function loadWithAbort(id) {
  const controller = new AbortController();

  const promise = Doc.find(id, {
    force: true,
    signal: controller.signal
  });

  // Example cancellation condition:
  setTimeout(() => {
    controller.abort();
  }, 100);

  return await promise;
}

async function listWithAbort() {
  const controller = new AbortController();

  const promise = Doc.list(
    { page: 1, limit: 20 },
    { signal: controller.signal }
  );

  // Cancel manually when needed:
  // controller.abort();

  return await promise;
}

async function saveWithAbort(doc) {
  const controller = new AbortController();

  return await doc.save({
    signal: controller.signal
  });
}
```

---

## **Why this works**

The built-in request path passes `opts.signal` into `fetch()`. Static APIs such as `find()`, `findByRouteKey()`, and `list()`, plus instance APIs such as `refresh()`, `save()`, and `delete()`, forward `signal` into the request flow. 

---

## **Gotchas**

* A custom `fetcher` must pass `opts.signal` to its own transport.
* Aborted requests throw according to the underlying transport behavior.
* Aborting does not automatically rollback local edits.

---

# **18. Example 16 — Model Debug Utility**

## **Scenario**

You want a reusable utility for inspecting a model’s cache, route index, identity state, and current instance state.

---

## **Code**

```js
export function inspectModel(ModelClass, id, routeValue = id) {
  const cache = ModelClass.getCache();

  const rawRecord = cache?.get?.(ModelClass.cacheKey(id));
  const routeIndex = cache?.get?.(ModelClass.routeIndexKey(routeValue));
  const identity = ModelClass.getIdentity(id);

  return {
    modelName: ModelClass.modelName(),
    primaryKey: ModelClass.pk(),
    routeKey: ModelClass.rk(),
    cacheKey: ModelClass.cacheKey(id),
    routeIndexKey: ModelClass.routeIndexKey(routeValue),
    rawRecord,
    routeIndex,
    identity,
    identityEnabled: ModelClass.identityEnabled(),
    identityJson: identity?.toJSON?.() || null,
    identityDirty: identity?.isDirty?.() || false,
    identityDirtyKeys: identity?.dirtyKeys?.() || []
  };
}
```

---

## **Usage**

```js
console.log(inspectModel(Doc, 1, "intro-to-rawnode"));
```

---

## **Why this works**

The utility uses public or advanced-but-real model APIs:

* `getCache()`
* `cacheKey()`
* `routeIndexKey()`
* `getIdentity()`
* `identityEnabled()`
* instance `toJSON()`
* instance `isDirty()`
* instance `dirtyKeys()`

All are defined in the source. 

---

## **Gotchas**

* This is a diagnostic helper, not a persistence API.
* Do not mutate `_attrs` or `_original` from debug tools.
* For large records, avoid dumping sensitive payloads to production logs.

---

# **19. Example 17 — Model-Backed Plain DOM Widget**

## **Scenario**

You want to use `Model.js` without components, directives, or a router.

---

## **HTML**

```html
<section id="doc-widget">
  <h1 id="doc-title">Loading...</h1>
  <p id="doc-summary"></p>
  <button id="reload-doc">Reload</button>
</section>
```

---

## **JavaScript**

```js
import { Model, HttpError } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const title = document.getElementById("doc-title");
const summary = document.getElementById("doc-summary");
const reload = document.getElementById("reload-doc");

let doc = null;

function render() {
  title.textContent = doc
    ? doc.get("title", "Untitled")
    : "Loading...";

  summary.textContent = doc
    ? doc.get("summary", "")
    : "";
}

async function load() {
  try {
    doc = await Doc.findByRouteKey("intro-to-rawnode");
    render();
  } catch (err) {
    title.textContent = "Could not load document.";
    summary.textContent = err instanceof HttpError
      ? err.message
      : "Unknown error.";
  }
}

reload.addEventListener("click", async () => {
  if (!doc) {
    await load();
    return;
  }

  await doc.refresh();
  render();
});

await load();
```

---

## **Why this works**

`Model.js` does not require a component system. It returns data objects with methods. Plain DOM code can safely render model values using `textContent`.

---

## **Gotchas**

* Do not use `innerHTML` for untrusted model fields.
* Call `refresh()` only when the model has a valid route key or ID.
* Handle `HttpError` at the UI boundary.

---

# **20. Example 18 — Route-Style Controller Pattern**

## **Scenario**

You want controller functions to load models and return view context.

This pattern stays compatible with routers without making the model depend on a router.

---

## **Code**

```js
import { Model, HttpError } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

export async function showDoc(ctx) {
  try {
    const doc = await Doc.findByRouteKey(ctx.params.slug);

    return {
      view: "docs.show",
      data: {
        doc,
        title: doc.get("title", "Untitled")
      }
    };
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) {
      return {
        view: "errors.404",
        data: {
          message: "Document not found."
        }
      };
    }

    throw err;
  }
}
```

---

## **Why this works**

The controller owns route context. The model owns record loading. The view layer receives model instances or safe plain values. This keeps responsibilities separated.

---

## **Gotchas**

* `ctx.params` is router-provided, not a `Model.js` concept.
* `view` rendering is external to `Model.js`.
* Use `bindParam()` only when your Store/router integration wants centralized param resolution.

---

# **21. Example 19 — Safe SSR/Hydration Seed**

## **Scenario**

The server renders a page and embeds safe raw JSON for the client to seed model cache.

---

## **HTML**

```html
<script type="application/json" id="__RAWNODE_STATE__">
{
  "doc": {
    "id": 1,
    "slug": "intro",
    "title": "Intro",
    "summary": "A short introduction."
  }
}
</script>

<h1 id="doc-title"></h1>
```

---

## **JavaScript**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const stateEl = document.getElementById("__RAWNODE_STATE__");

const state = JSON.parse(stateEl.textContent || "{}");

const doc = Doc.upsert(state.doc);

document.getElementById("doc-title").textContent =
  doc.get("title", "Untitled");
```

---

## **Why this works**

`upsert()` expects raw model data, stores it in cache, writes route-key mapping when possible, and returns a model instance. This is the cleanest way to hydrate model state from server-provided raw JSON. 

---

## **Gotchas**

* Hydration payloads are visible to the browser.
* Do not embed secrets.
* Use explicit server-side payload allowlisting.

---

# **22. Example 20 — Safe Error Mapping into `model.errors`**

## **Scenario**

Your API returns validation errors and you want to attach them to the model instance.

---

## **Code**

```js
import { Model, HttpError } from "./Model.js";

class Profile extends Model {
  static endpoint = "/api/profile";
}

async function saveProfile(profile) {
  profile.errors = {};

  try {
    await profile.save();

    return true;
  } catch (err) {
    if (err instanceof HttpError) {
      if (err.status === 422) {
        profile.errors = err.payload?.errors || {};
        return false;
      }

      profile.errors = {
        _global: [err.message]
      };

      return false;
    }

    throw err;
  }
}
```

---

## **Usage**

```js
const profile = await Profile.find("me");

profile.set("name", "");

const ok = await saveProfile(profile);

if (!ok) {
  console.log(profile.errors);
}
```

---

## **Why this works**

`Model.js` initializes `errors = {}` on each instance but does not populate it automatically. Mapping validation payloads into `model.errors` is an app-level pattern that uses an existing instance field. 

---

## **Gotchas**

* Error payload shape is API-specific.
* Do not render error messages with `innerHTML`.
* A custom fetcher must throw `HttpError` if you want this pattern.

---

# **23. Final Example Selection Guide**

| Need                    | Use This Example |
| ----------------------- | ---------------- |
| Smallest real model     | Example 1        |
| Production base class   | Example 2        |
| Demo without backend    | Example 3        |
| Slug URLs               | Example 4        |
| Router param resolution | Example 5        |
| Edit form               | Example 6        |
| Optimistic UI           | Example 7        |
| Reactive read           | Example 8        |
| Sensitive data          | Example 9        |
| Save/delete hooks       | Example 10       |
| Tests                   | Example 11       |
| Logout cleanup          | Example 12       |
| Payload allowlisting    | Example 13       |
| Query params            | Example 14       |
| Cancellation            | Example 15       |
| Debugging               | Example 16       |
| Plain DOM widget        | Example 17       |
| Controller integration  | Example 18       |
| SSR seed                | Example 19       |
| Validation errors       | Example 20       |

---

# **24. Final Implementation Rules**

These examples all follow the same rules:

## **Rule 1 — Define one model subclass per resource**

```js
class Doc extends ApiModel {
  static endpoint = "/api/docs";
}
```

## **Rule 2 — Keep cache entries raw**

```js
Doc.upsert(rawPayload);
```

not:

```js
Doc.getCache().set(Doc.cacheKey(id), docInstance);
```

## **Rule 3 — Use `save()` for remote persistence**

```js
await doc.save();
```

## **Rule 4 — Use `commit()` only for local cache checkpoints**

```js
doc.commit();
```

## **Rule 5 — Use `routeKeyName` only when the backend supports it**

```js
static routeKeyName = "slug";
```

## **Rule 6 — Override `showUrl()` for nonstandard item URLs**

```js
static showUrl(key) {
  return `/api/docs/by-slug/${encodeURIComponent(String(key ?? ""))}`;
}
```

## **Rule 7 — Keep sensitive data out of persistent model caches**

Use `static cache` for volatile models.

## **Rule 8 — Reset identity maps at session boundaries**

```js
Doc.clearIdentityMap();
```

---

# **25. Summary**

This implementation pack shows `Model.js` in its most useful real-world shapes:

* as a simple CRUD base
* as a shared production API model
* as a mockable test subject
* as a route-aware document model
* as a Store param participant
* as an edit-form state object
* as an optimistic cache actor
* as a reactive cache selector adapter
* as a safe model for sensitive data
* as a source of lifecycle hooks
* as an SSR hydration target

The strongest production pattern remains:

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

Then:

```js
const doc = await Doc.findByRouteKey("intro");

doc.title = "Updated";

if (doc.isDirty()) {
  await doc.save();
}
```

That is the complete practical loop: **load raw data, work with a live model instance, track edits, persist intentionally, and keep cache state disciplined**.

---

Reply: **“Begin Chapter 19”** to continue with an optional final condensed quick-reference card.

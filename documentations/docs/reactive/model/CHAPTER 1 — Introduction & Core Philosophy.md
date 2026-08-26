# **RawNode Reactive — `core/Model.js` Documentation**

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **Table of Contents**

* [1. Introduction](#1-introduction)
* [2. What Problem `Model.js` Solves](#2-what-problem-modeljs-solves)
* [3. Public Surface at a Glance](#3-public-surface-at-a-glance)
* [4. Relationship to the RawNode Reactive Stack](#4-relationship-to-the-rawnode-reactive-stack)
* [5. Core Philosophy](#5-core-philosophy)
* [6. When to Use It vs Not Use It](#6-when-to-use-it-vs-not-use-it)
* [7. Mental Model at a Glance](#7-mental-model-at-a-glance)
* [8. Smallest Useful Examples](#8-smallest-useful-examples)
* [9. Guarantees, Gotchas, and Non-Goals](#9-guarantees-gotchas-and-non-goals)
* [10. Summary](#10-summary)

---

# **1. Introduction**

`Model.js` is RawNode Reactive’s **frontend model base class** for endpoint-backed data. It is designed for developers who want a single abstraction that covers **fetching**, **caching**, **identity**, **dirty tracking**, **CRUD**, **route-key serialization**, and **router/store interoperability** without turning the cache itself into a bag of live class instances. The file exports exactly three public classes: **`HttpError`**, **`Model`**, and **`ModelQuery`**, with `Model` as the central abstraction.  

This module is best understood as **“ActiveRecord-ish for RawNode Reactive”**, not as a full ORM. You subclass `Model`, define a few static properties such as `endpoint`, `primaryKey`, or `routeKeyName`, and then the base class gives you a consistent data lifecycle: `find`, `list`, `save`, `delete`, `refresh`, `commit`, `rollback`, identity-map hydration, and optional proxy-backed attribute access such as `doc.title` instead of `doc.get("title")`.   

The most important architectural idea in this file is simple and deliberate:

> **Note**
> The cache stores **raw JSON objects**, not model instances. Live model objects are created on demand from that raw data, and—when identity mapping is enabled—reused in memory so the same primary key resolves to the same live object inside the current tab/session.   

That split gives the module a very practical balance:

* persistence and cross-tab sync stay **data-oriented**
* your UI code still gets **ergonomic model instances**
* unsaved local edits can be **preserved during re-hydration**
* router params can round-trip through **route keys** instead of only numeric IDs.  

---

# **2. What Problem `Model.js` Solves**

Modern frontend applications often hit the same five pain points over and over.

### **✔ Challenge 1 — CRUD logic gets repeated across every entity**

Without a shared base class, each resource ends up re-implementing:

* how to build URLs
* how to fetch
* how to serialize request bodies
* how to store fetched data
* how to refresh or delete records

### **✔ Challenge 2 — Caches and object instances drift apart**

A plain cache can store server payloads, but your UI usually wants a richer object with methods like `.save()` or `.delete()`.

### **✔ Challenge 3 — Concurrent reads trigger duplicate requests**

Two components asking for the same record at the same time should not always create two network calls.

### **✔ Challenge 4 — Fresh server data can clobber local unsaved edits**

Once a user edits a record locally, automatic hydration can become destructive unless the model layer explicitly protects dirty fields.

### **✔ Challenge 5 — Routes and models need a shared identity language**

A router wants a URL-safe key such as `slug`, but data layers often default to `id`. Good DX means both should cooperate.

---

# **`Model.js` solves these in one place.**

### **✓ Unified endpoint-driven CRUD**

A subclass defines metadata; the base class handles request execution, URL building, and standard persistence flows.

### **✓ Raw-cache + live-instance split**

Raw objects live in cache. `Model.from(...)` turns them into rich instances only when needed.

### **✓ In-flight request de-duplication**

`find()` reuses the same pending promise for the same model name and key.

### **✓ Dirty-aware hydration**

Identity-map hydration can preserve unsaved local changes by default.

### **✓ Route-key ergonomics**

`getRouteKey()` / `toRouteKey()` and `bindParam()` make the model layer router-friendly.    

---

# **3. Public Surface at a Glance**

The table below reflects the module’s direct exports as defined in the source.  

| Export       | Type  | Role                                                                                                   | Status      |
| ------------ | ----- | ------------------------------------------------------------------------------------------------------ | ----------- |
| `HttpError`  | Class | Represents non-OK HTTP responses, carrying `status` and `payload`                                      | ✅ Confirmed |
| `Model`      | Class | Subclassable base model with CRUD, caching, identity map, events, proxy attrs, and Store param binding | ✅ Confirmed |
| `ModelQuery` | Class | Tiny fluent query helper that accumulates params and delegates to `Model.list()`                       | ✅ Confirmed |

`Model` is the heart of the file. `HttpError` exists to make failed requests inspectable, and `ModelQuery` is intentionally lightweight: it is not a database query engine, only a fluent wrapper over request params and `list()` execution.  

---

# **4. Relationship to the RawNode Reactive Stack**

`Model.js` is not an isolated utility. It is explicitly wired to RawNode Reactive’s store layer.

By default:

* `Model.store` points at the exported default store from `Store.js`
* `Model.getCache()` prefers `this.cache`, then `store.models`, then `store.cache`
* `Model.bindParam()` expects `Store.param(...)` support for route-param resolution.   

In the provided `Store.js`, the default `GlobalStore` creates a dedicated **`models`** cache with:

* `ttl: 10 * 60 * 1000`
* persistence enabled with key `app_models`
* cross-tab broadcast enabled. 

That means `Model.js` does **not** implement persistence or cross-tab broadcasting by itself. It delegates those concerns to the store/cache layer and focuses on model semantics on top of that storage.  

> **Important**
> `Model.bindParam()` is intentionally careful not to let `Store.resolveParam()` cache live model instances inside store persistence/broadcast layers. It calls `Store.param()` with `cache: 'none'`, then lets `Model` manage raw-data caching through its own `findByRouteKey()` and `upsert()` flow. That is a very intentional design choice, not an accident.  

---

# **5. Core Philosophy**

`Model.js` has a very clear philosophy. Once you understand these principles, the entire file becomes predictable.

### **1. Persist data, not objects**

The cache layer stores plain payloads. That keeps persistence, broadcast, and serialization simple and safe. Model instances are reconstructed from raw payloads when needed. 

### **2. One record should feel like one live object**

When identity mapping is enabled, the same primary key resolves to one shared in-memory instance per model subclass. This reduces UI drift and keeps different parts of the app talking about the same record object. The default identity config is:

* `enabled: true`
* `subscribe: true`
* `preserveDirty: true`  

### **3. Unsaved edits deserve protection**

When new raw data arrives and the current instance is dirty, `_identityHydrate()` updates only non-dirty keys if `preserveDirty` is enabled. That is a thoughtful default for real applications. 

### **4. Models should be ergonomic to use in templates and UI code**

With proxy access enabled by default, unknown property reads/writes fall through to `_attrs`, which means `doc.title`, `"title" in doc`, and enumeration behave like attribute access instead of forcing `get()` and `set()` everywhere.  

### **5. Routing should not be an afterthought**

The model knows both its primary key and its route key. `getRouteKey()` prefers the configured route key and falls back to the primary key, which makes reverse routing and route parameter resolution much cleaner. 

### **6. Extension points should stay simple**

The module exposes overridable statics such as:

* `type`
* `endpoint`
* `primaryKey`
* `routeKeyName`
* `cachePrefix`
* `cacheTtlMs`
* `useProxy`
* `store`
* `cache`
* `fetcher`

That keeps the base class opinionated enough to be useful, but open enough for real-world apps. 

---

# **6. When to Use It vs Not Use It**

## **Use `Model.js` when:**

* your data comes from a predictable HTTP endpoint
* you want one shared abstraction for fetch, cache, save, refresh, and delete
* the same record may appear in multiple places and should behave like one live object
* route params should resolve to model instances cleanly
* you want raw payloads persisted, but still want ergonomic instances in memory

## **Do not reach for `Model.js` when:**

* the state is purely local UI state with no remote endpoint
* you need a full relational ORM with built-in eager loading, relation querying, or schema rules
* you do not want proxy-based attribute access semantics
* your data lifecycle is so custom that a thin model base would add more ceremony than value

`Model.js` is strongest when you have **endpoint-backed records** that need both **durable cached data** and **pleasant live-object ergonomics**. It is not trying to replace every other state primitive in RawNode Reactive. That boundary is visible in the file itself: it initializes `errors`, `meta`, and `relations`, but relation loading or validation systems are not implemented here. 

> **Warning**
> Network operations depend on either a custom `static fetcher` or a global `fetch`. Also, `indexUrl()` throws if you forget to define `static endpoint`. 

---

# **7. Mental Model at a Glance**

Here is the shortest accurate mental model for the module:

```text
Server / API / custom fetcher
            │
            ▼
      Model.request()
            │
            ▼
    _ingestPayload(payload)
            │
            ▼
      upsert(raw JSON)
        │         │
        │         └── store routeKey → id index
        ▼
  cache.set(raw record)
            │
            ▼
       Model.from(raw)
            │
            ▼
   identity map (optional)
            │
            ▼
    live Model instance
  (proxy attrs + dirty state)
            │
   ┌────────┼─────────┐
   ▼        ▼         ▼
save()   refresh()  delete()
            ▲
            │
      bindParam() / Store.param()
      router params / reverse routing
```

The key idea is that **cache is the durable raw-data layer**, while **instances are the live working layer**. The two are connected, but they are not the same thing. `from()` creates or reuses an instance, `upsert()` writes raw payloads, and the identity map optionally keeps a single live instance synchronized with cache updates. Lifecycle events such as `hydrated`, `saving`, `saved`, `deleting`, and `deleted` hang off that flow.    

---

# **8. Smallest Useful Examples**

## **Example 1 — The simplest endpoint-backed model**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
}

const doc = await Doc.find(1);

console.log(doc.title); // proxy-backed attribute access

doc.title = "Updated title";

if (doc.isDirty()) {
  await doc.save(); // PUT /api/docs/1
}
```

Why this works:

* `find(1)` will first check cache unless `force: true` is passed
* unknown properties like `doc.title` are resolved through the proxy into `_attrs`
* `isDirty()` compares the current JSON snapshot against the original one
* `save()` chooses `PUT` for existing records and updates the current instance from the server response.   

## **Example 2 — A route-key-aware model**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

const draft = Doc.make({
  title: "Intro to RawNode",
  slug: "intro-to-rawnode"
});

console.log(draft.toRouteKey()); // "intro-to-rawnode"

await draft.save(); // POST /api/docs
```

Here, `toRouteKey()` and `getRouteKey()` prefer `slug` over `id`. That matters for router integration, parameter serialization, and for existing models when `refresh()`, `save()`, or `delete()` need to compute a show URL.  

## **Example 3 — Binding a router/store param**

```js
import { Model } from "./Model.js";

class Doc extends Model {
  static endpoint = "/api/docs";
  static routeKeyName = "slug";
}

Doc.bindParam("doc", { routeParam: "slug" });
```

This registers a Store param resolver that loads the model by route key while leaving raw-data caching under `Model`’s control instead of letting Store persistence cache live instances directly.  

---

# **9. Guarantees, Gotchas, and Non-Goals**

The matrix below summarizes the most important behavior boundaries already visible in the source.

| Topic                    | What the code guarantees                                                        |
| ------------------------ | ------------------------------------------------------------------------------- |
| Cache contents           | Raw JSON objects are cached, not model instances                                |
| Identity map             | In-memory only, per subclass, optional but enabled by default                   |
| Dirty preservation       | Enabled by default during identity hydration                                    |
| In-flight de-duplication | Implemented for `find()` on a per-model-name/per-key basis                      |
| Proxy ergonomics         | Enabled by default; can be disabled with `static useProxy = false`              |
| Query builder            | `ModelQuery` is a small param accumulator over `Model.list()`                   |
| Error model              | Non-OK responses throw `HttpError(status, message, payload)`                    |
| Store integration        | `bindParam()` uses `Store.param()` but avoids Store-side model-instance caching |

This is what makes `Model.js` feel disciplined: it is powerful, but narrowly scoped. It does not touch the DOM, it does not perform HTML rendering, and it does not implement a relation system or schema/validation DSL inside this file. Its safety surface is mostly about transport and identity: `showUrl()` encodes the path segment, query strings are built with `URLSearchParams`, request bodies default to JSON when not using `FormData`, and failed responses become structured `HttpError` objects instead of silent failures.   

> **Warning**
> For existing models, `refresh()`, `save()`, and `delete()` all resolve their URL from `getRouteKey()`, not strictly from the primary key. If your configured route key is mutable and you change it locally before saving, the target URL changes with it.  

---

# **10. Summary**

`Model.js` is the **data-record backbone** of RawNode Reactive’s frontend MVC story. Its job is not to be a maximal ORM. Its job is to make real endpoint-backed models feel **consistent**, **cache-friendly**, **route-aware**, and **safe to use in UI code**.

The philosophy is crisp:

* **raw payloads** belong in cache
* **live model instances** belong in memory
* **identity** should be stable
* **dirty local edits** should not be casually lost
* **route keys** should be first-class
* **integration points** should stay small and explicit.   

The next chapter moves from philosophy to mechanics: exactly how the lifecycle flows through `from()`, `upsert()`, identity-map hydration, cache subscription, events, URL building, and network execution.

---

Reply: **“Begin Chapter 2”** to continue.

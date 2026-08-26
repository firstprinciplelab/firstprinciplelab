---
title: Mental Model
description: CHAPTER 3 — Mental Model, Lifecycle, and Internal Architecture
section: rawmongo-mongo
docPath: rawmongo/mongo
category: Mental Model
sourceFile: src/rawmongo/orm/mongo.js
tags: [rawmongo, mongo, driver]
---


*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Chapter Summary**

This chapter explains how `Mongo` actually works at runtime. The short version is: `Mongo` is a public ORM-layer export, but it does almost no ORM work itself. It stores two shared class-level values, resolves a client and database name, and immediately hands off to the driver path `client.db(dbName).collection(collectionName)`. The important architecture is therefore the **handoff path** and the **integration points**, not hidden internal logic.

> **✅ Confirmed**
>
> `Mongo` is class-shaped, but operationally it behaves like a thin factory and router into the driver stack.

---

### **2. Where `Mongo` Sits in the Stack**

RawMongo’s package export surface places `Mongo` in the ORM section beside `Model`, `QueryBuilder`, and `Validator`. That placement is accurate from an ergonomics perspective, but execution-wise `Mongo` moves almost immediately into driver objects. Its constructor returns a `Collection`, not a custom ORM wrapper, and its `db()` method returns a `Db`.

A useful mental map is:

| Layer                | Primary object       | What `Mongo` does there                             |
| -------------------- | -------------------- | --------------------------------------------------- |
| Package API          | `Mongo` export       | Public entrypoint                                   |
| Shared runtime state | `_client`, `_dbName` | Stores defaults                                     |
| Driver bridge        | `Db`, `Collection`   | Delegates immediately                               |
| Fluent querying      | `QueryBuilder`       | Optional via `Mongo.table()`                        |
| Model layer          | `Model`              | Used only as a fallback source of client/db context |

That is why `Mongo` feels convenient without being “heavy.” It is a very small bridge between app code and the native driver-style surfaces.

---

### **3. Lifecycle: From Bootstrap to Raw Handle**

#### **3.1 The preferred bootstrap path**

The most reliable stack-wide bootstrap path is `MongoClient.connect()`. On successful connection, RawMongo wires **both** `Model` and `Mongo` to the same client, computes the default database name from the connection string path, assigns that database to `Model._dbName`, and stores it on `Mongo` through `Mongo.setDbName(defaultDb)`. That is the code path that keeps raw access and model access aligned without extra manual wiring.

```text picker
MongoClient.connect()
  -> Model.setClient(this)
  -> Mongo.setClient(this)
  -> Model._dbName = defaultDb
  -> Mongo.setDbName(defaultDb)
```

#### **3.2 The per-call resolution path**

After bootstrap, `new Mongo("users")` performs only three steps:

1. resolve a client
2. resolve a database name
3. return `client.db(dbName).collection(collectionName)`

The exact precedence is:

```text picker
client:
  options.client
  -> Mongo._client
  -> Model._client

dbName:
  options.dbName
  -> Mongo._dbName
  -> Model._dbName
  -> "test"
```

If no client resolves, the constructor throws the exact error:

```text picker
Mongo: Client not connected. Call Mongo.setClient(client) first.
```

That error is raised before any `Db` or `Collection` object is created.

#### **3.3 The actual object-creation chain**

The constructor body in `mongo.js` returns:

```js picker
client.db(dbName).collection(collectionName)
```

In RawMongo, `MongoClient.db(dbName)` returns `new Db(this, name)`, and `Db.collection(name, options)` returns `new Collection(this, name, options)`. So `Mongo` does **not** instantiate `Collection` directly; it delegates through the normal driver route.

```text picker
new Mongo("users")
  -> client.db(dbName)
  -> new Db(client, dbName)
  -> db.collection("users")
  -> new Collection(db, "users")
```

#### **3.4 No `Mongo`-level teardown**

`Mongo` owns no connection lifecycle. There is no `connect()`, no `close()`, and no resource cleanup method in the module. Teardown is owned by `MongoClient.close()`, which closes the underlying pool if present. That means `Mongo` should be understood as a **consumer of runtime state**, not an owner of it.

> **Warning**
>
> `Mongo` is not the right place to reason about pool shutdown, session lifecycle, or transaction cleanup. Those responsibilities remain in the driver layer.

---

### **4. Shared State and Architectural Invariants**

#### **4.1 What state `Mongo` actually keeps**

`Mongo` has only two class-level fields:

| Field           | Purpose                      | Scope      | Stable public API? |
| --------------- | ---------------------------- | ---------- | ------------------ |
| `Mongo._client` | Shared default client        | Class-wide | No                 |
| `Mongo._dbName` | Shared default database name | Class-wide | No                 |

The public ways to mutate those fields are `Mongo.setClient(client)` and `Mongo.setDbName(name)`. There is no cache, registry, epoch counter, or per-collection memoization inside this module.

#### **4.2 One-way fallback into `Model`**

A subtle but important architectural fact is that `Mongo` can reuse `Model` state, but `Model` does **not** reuse `Mongo` state.

`Mongo` resolves client/db from `Model._client` and `Model._dbName` as fallbacks. By contrast, `Model._resolveClient()` only checks `this._client || Model._client`, and its collection path is model-owned. It never consults `Mongo._client` or `Mongo._dbName`.

> **Warning**
>
> The bridge is one-way.
> Setting only `Mongo.setClient(client)` helps `Mongo`, but it does not automatically make `Model.query()` work. `MongoClient.connect()` avoids that mismatch by wiring both layers in one place.

#### **4.3 No `Mongo`-level collection cache**

Because `Mongo` calls `client.db(...).collection(...)` directly, and because those downstream methods allocate new `Db` and `Collection` instances, repeated `Mongo` calls do not reuse a cached collection handle at the `Mongo` layer. That is a deliberate contrast with `Model._collection()`, which caches a resolved collection per subclass and invalidates the cache using `Model._clientEpoch` when the client changes.

This difference matters in practice:

* `Mongo` favors simplicity and directness
* `Model` favors repeated model-centric access efficiency

---

### **5. The Builder Path: Raw vs Hydrated Querying**

#### **5.1 What `Mongo.table(name)` really creates**

`Mongo.table(name)` is just:

```js picker
return new Mongo(name).table();
```

Then `Collection.table()` returns:

```js picker
new QueryBuilder(this)
```

and `QueryBuilder` defaults `modelClass = null` and `cache = null` when those arguments are omitted.

That means the full path is:

```text picker
Mongo.table("users")
  -> Collection
  -> QueryBuilder(collection, null, null)
```

#### **5.2 Why `Mongo.table()` returns raw documents**

`QueryBuilder.get()` only hydrates when `this.modelClass` is present. If a model class exists, it calls `Model._hydrateMany()` or constructs model instances. Otherwise it returns the raw query results array unchanged. Since `Mongo.table()` does not pass a model class, its reads are raw-document reads by default.

#### **5.3 How `Model.query()` differs**

`Model.query()` constructs the builder differently:

```js picker
new QueryBuilder(this._collection(), this, this._cacheEngine())
```

That means model queries are both:

* **model-aware**
* **cache-aware**, if a cache engine is configured

#### **5.4 Side-by-side mental model**

| Entry path             | Builder shape                           | Hydration by default | Cache engine passed  |
| ---------------------- | --------------------------------------- | -------------------- | -------------------- |
| `Mongo.table("users")` | `QueryBuilder(collection, null, null)`  | No                   | No                   |
| `User.query()`         | `QueryBuilder(collection, User, cache)` | Yes                  | Yes, when configured |

This is one of the most important distinctions in the module family. `Mongo.table()` is not a model shortcut. It is a **raw builder shortcut**.

---

### **6. Integration Points Across RawMongo**

#### **6.1 With `MongoClient`**

`MongoClient.connect()` is the main automatic integration point. It makes `Mongo` usable without per-call options and keeps its defaults aligned with the model layer. That is the intended happy path for application bootstrapping.

#### **6.2 With `Db` and `Collection`**

`Mongo` does not define its own CRUD surface. The CRUD methods come from the returned `Collection`, because the constructor hands back a driver `Collection` instance via `Db.collection()`. This keeps collection semantics driver-like instead of inventing a second wrapper API.

#### **6.3 With `Model`**

`Model.native()` is the model-centric raw escape hatch, whereas `Mongo` is the collection-name-centric raw entrypoint. They can meet at the same underlying driver layer, but their ergonomics differ:

* `Mongo` starts from a **collection name**
* `Model.native()` starts from a **model class**
* `Model.query()` adds **hydration** and optional **cache**
* `Mongo.table()` stays **raw**

#### **6.4 With tooling**

`Mongo.table()` is also used outside ordinary request-time CRUD. `Migrator.run()` reads existing migration names through `Mongo.table('migrations').pluck('migration')`, which is a concrete example of `Mongo` serving as a lightweight tooling bridge rather than a model abstraction.

#### **6.5 With the package surface**

RawMongo re-exports `Mongo` from the main package index, so this module is not hidden infrastructure. It is part of the supported top-level interface alongside `Model` and `QueryBuilder`.

---

### **7. Public API vs Important Internal Machinery**

#### **7.1 Public API**

The stable public surface remains the methods documented in Chapter 2:

* constructor path
* `setClient`
* `setDbName`
* `collection`
* `get`
* `db`
* `table`

#### **7.2 Important internal machinery**

These details are not “extra API,” but they explain the public behavior:

* fallback to `Model._client` / `Model._dbName`
* delegation to `MongoClient.db()` and `Db.collection()`
* raw-builder creation through `Collection.table()`
* hydration behavior controlled by `QueryBuilder.modelClass`
* absence of `Mongo`-level handle caching

#### **7.3 Not part of the stable API**

Direct mutation of these fields should be treated as internal implementation detail:

* `Mongo._client`
* `Mongo._dbName`

The supported public configuration path is still `setClient()` / `setDbName()` or automatic wiring through `MongoClient.connect()`.

---

### **8. Practical Architectural Guidance**

`Mongo` is the right abstraction when your primary fact is the collection name and you want raw driver behavior with minimal ceremony. It is the wrong abstraction when you need model hydration, model cache integration, model registries, or model-owned collection caching. Those capabilities live on the `Model` path, not in `Mongo`.

In multi-layer applications, the safest pattern is to let `MongoClient.connect()` wire both `Model` and `Mongo`. In test setups or special routing scenarios, use per-call `client` / `dbName` overrides when you need call-local isolation instead of mutating class-wide defaults. That recommendation follows directly from the fact that `Mongo` stores only shared class state and consults per-call overrides first.

---

### **9. Chapter Summary**

The internal architecture of `Mongo` is intentionally small:

* two shared defaults
* one fallback bridge into `Model`
* one immediate handoff into `Db` and `Collection`
* one optional raw-builder path through `QueryBuilder`

That design makes `Mongo` easy to reason about. It is not a second ORM. It is RawMongo’s **collection-name-based raw access facade** that stays close to driver semantics while still integrating cleanly with the rest of the stack.



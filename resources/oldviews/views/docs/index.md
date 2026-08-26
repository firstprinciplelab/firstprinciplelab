# **RawMongo — Model / model.js Documentation**

## **CHAPTER 1 — Introduction, Fit, and Mental Model**

*(Production-Grade, Enterprise-Level Documentation)*

---

`model.js` is RawMongo’s high-level ORM base class. It gives a model subclass three roles at once: a document wrapper for instance-centric CRUD, a static entry point into `QueryBuilder`, and a large proxy surface over the underlying raw `Collection`. That makes `Model` the bridge between Laravel-style ergonomics and driver-level MongoDB control: you can create and save hydrated model instances, define relationship helpers and serialization behavior, and still drop down to raw cursors, raw command results, or the native collection handle whenever needed.  

## **Table of Contents**

1. Introduction
2. Export Overview
3. When to Use It vs Not Use It
4. Mental Model
5. Quick Start
6. Early Gotchas That Matter
7. Summary

---

# **1. Introduction**

`Model` sits in RawMongo’s ORM layer, above `Collection` and alongside `QueryBuilder`, `Validator`, and `Mongo`. It does not replace the driver. Instead, it wraps the driver with a model-shaped API: subclass it, optionally define `schema`, override `collectionName` when needed, and then use instance methods such as `save()` and `delete()` or static helpers such as `query()`, `findById()`, `latest()`, `createIndex()`, and `native()`. 

This file is intentionally hybrid.

It includes:

* **document-oriented behavior** such as `new User(data)`, `save()`, `fill()`, `toJSON()`
* **query-oriented behavior** through `query()`, `where()`, `select()`, `orderBy()`
* **relationship starters** such as `hasMany()`, `belongsTo()`, `morphTo()`
* **collection passthroughs** for indexes, stats, sharding, Atlas Search, and raw CRUD

That breadth is not accidental. The code is written so that `Model` can be a convenient default surface for application code without removing access to lower-level MongoDB semantics.  

> **Warning**
> This module should be treated as a **server-side Node runtime module**. `Model` depends on `QueryBuilder`, and `QueryBuilder` imports `node:crypto`; normal use also depends on the RawMongo driver stack (`MongoClient`, `Db`, `Collection`).  

---

# **2. Export Overview**

This module has one public export.

| Export  | Type  | Purpose                                                                                                                                       | Stable?         |
| ------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `Model` | Class | Base class for ORM-style models with query-builder entry points, relationship helpers, serialization helpers, and raw collection passthroughs | ✅ Public export |

`Model` is re-exported from RawMongo’s package entrypoint, so it is part of the intended public API surface. 

## **Important Internal Machinery Introduced in This File**

| Internal name               | Kind          | Why it exists                                                                      | Public?                 |
| --------------------------- | ------------- | ---------------------------------------------------------------------------------- | ----------------------- |
| `kCollectionCache`          | `Symbol`      | Caches a resolved `Collection` handle per subclass                                 | No                      |
| `kAttrMetaCache`            | `Symbol`      | Caches accessor/mutator lookup metadata per subclass                               | No                      |
| `kRegistered`               | `Symbol`      | Tracks whether a subclass has already been auto-registered for polymorphic lookups | No                      |
| `Model._clientEpoch`        | static number | Invalidates cached collection handles after client changes                         | Internal, user-relevant |
| `Model._registry`           | static `Map`  | Global registry for polymorphic relation resolution                                | Internal, user-relevant |
| `Model._dynamicMorphModels` | static `Map`  | Caches dynamically generated morph fallback classes                                | Internal, user-relevant |

These are not stable user-facing APIs, but they matter because they explain caching, polymorphic relations, and cross-subclass behavior. 

---

# **3. When to Use It vs Not Use It**

## **Use `Model` when you want…**

| Scenario                            | Why `Model` fits                                                                                                                                              |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| document-centric CRUD               | `create()`, instance `save()`, `delete()`, `fill()`, `toJSON()`                                                                                               |
| hydrated query results              | `query()` injects the model class into `QueryBuilder`, so methods like `get()`, `first()`, `find(id)`, `paginate()`, and `lazy()` can produce model instances |
| relationship query starters         | `hasMany()`, `belongsTo()`, `belongsToMany()`, `hasManyThrough()`, `morphMany()`, `morphTo()`                                                                 |
| optional schema validation/defaults | instance `validate()` delegates to `Validator.validate()` when `schema` is defined                                                                            |
| easy escape hatches                 | `native()` returns the raw `Collection`, and many static methods proxy directly to collection-level APIs                                                      |

`Model` is a strong choice when your application code wants a single class to represent storage location, validation entry point, relation helpers, and query starting point.   

## **Do not use `Model` as your default choice when…**

| Need                                                                                  | Better fit                             | Why                                                                   |
| ------------------------------------------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------- |
| pure raw driver CRUD or cursors                                                       | `Collection`                           | no model hydration layer, direct driver semantics                     |
| fluent query composition without model instances                                      | `QueryBuilder` or `Collection.table()` | avoids document wrapper concerns                                      |
| direct collection factory behavior                                                    | `Mongo`                                | `new Mongo(name)` / `Mongo.collection(name)` returns raw `Collection` |
| deployment-time index / collection management                                         | `Schema` / `Migrator`                  | those modules are for migration/tooling concerns                      |
| strict ORM features such as dirty tracking, hooks, eager loading, or relation loading | not provided here                      | this file does not implement them                                     |

This module is deliberately lightweight. It does **not** implement dirty-state tracking, lifecycle hooks, eager loading, or a full data-mapper abstraction. On update, `save()` simply builds a `$set` document from every non-`_id` field currently present in `_doc`.  

> **Note**
> The code exposes `static get defaults()`, but `create()` and `save()` do not read that hook. Defaults are only applied through `Validator.validate()` when they are declared inside `schema` rule objects. ✅ Confirmed.  

---

# **4. Mental Model**

## **4.1 Think of `Model` as three layers in one class**

### **Layer A — Instance wrapper around a document**

An instance stores its live document in `this._doc` and mirrors `_id` in `this._id`. Instance methods such as `get()`, `set()`, `fill()`, `save()`, `delete()`, `toJSON()`, and relationship helpers operate from that state. 

### **Layer B — Static query factory**

Static methods `query()`, `where()`, `select()`, `orderBy()`, and `first()` create a `QueryBuilder` that knows:

* which `Collection` to query
* which model class should be used for hydration
* which cache engine should be passed through

That is how `User.query().get()` returns `User[]` instead of plain documents.  

### **Layer C — Static collection proxy**

A large part of the class forwards directly to the underlying `Collection`: indexes, stats, raw CRUD, sharding helpers, validation commands, Atlas Search index helpers, and management commands. Some of these return raw driver results, and some hydrate back into model instances only in the dedicated hydrated helper variants. 

## **4.2 Lifecycle and state**

### **Class-level shared state**

| State                 | Scope                             | Meaning                                               |
| --------------------- | --------------------------------- | ----------------------------------------------------- |
| `_client`             | base class or subclass            | the client used to resolve `db().collection()`        |
| `_cache`              | base class or subclass            | cache engine later injected into `QueryBuilder`       |
| `_clientEpoch`        | global across the model hierarchy | invalidation counter for cached collection handles    |
| `_registry`           | global across subclasses          | explicit name → model mapping for polymorphic lookup  |
| `_dynamicMorphModels` | global across subclasses          | fallback model-class cache for unresolved morph types |

### **Instance-level state**

| State  | Meaning                                              |
| ------ | ---------------------------------------------------- |
| `_doc` | the current wrapped document                         |
| `_id`  | mirror of `_doc._id`, kept in sync in selected paths |

### **Collection-handle cache**

`_collection()` resolves `client.db(dbName).collection(collectionName)` and caches it per subclass, keyed by current client epoch, client identity, db name, and collection name. Any `setClient()` call bumps the global epoch so those caches invalidate without scanning all subclasses. 

## **4.3 Where the default database comes from**

`Model` itself does not connect. It expects a client to have been assigned already. The most important integration point is `MongoClient.connect()`, which automatically calls `Model.setClient(this)` and sets `Model._dbName` from the connection string path (or `"test"` when no path is present). That is why most normal app code can define subclasses and start querying immediately after connecting the client. 

## **4.4 Flow diagram**

```text
MongoClient.connect()
        │
        ├─> Model.setClient(client)
        └─> Model._dbName = defaultDbFromUrl

class User extends Model
        │
        ├─ collectionName => "users" (unless overridden)
        ├─ schema => optional Validator input
        └─ query() => QueryBuilder(collection, User, cache)

new User(data)
        │
        ├─ _doc = data
        ├─ _id = data?._id ?? null
        └─ auto-register subclass name for morph lookups

save()
        │
        ├─ validate() -> Validator.validate(_doc, schema)?
        ├─ if _doc._id exists:
        │      updateOne({ _id }, { $set: all non-_id fields })
        └─ else:
               insertOne(_doc) -> mutate _doc._id and this._id

query()/finders
        │
        ├─ raw docs from Collection
        └─ _hydrateOne/_hydrateMany -> model instances (selected helpers only)

relationships
        │
        ├─ hasMany/belongsTo/... -> QueryBuilder
        └─ morphTo() -> registry lookup or dynamic fallback class -> find(id)
```



---
title: Mental Model
description: CHAPTER 1 — Introduction, Fit, and Mental Model
section: rawmongo-model
docPath: rawmongo/model
category: Mental Model
sourceFile: src/rawmongo/orm/model.js
tags: [rawmongo, model, orm]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`model.js` is RawMongo’s high-level ORM base class. It gives a model subclass three roles at once: a document wrapper for instance-centric CRUD, a static entry point into `QueryBuilder`, and a large proxy surface over the underlying raw `Collection`. That makes `Model` the bridge between Laravel-style ergonomics and driver-level MongoDB control: you can create and save hydrated model instances, define relationship helpers and serialization behavior, and still drop down to raw cursors, raw command results, or the native collection handle whenever needed.  

### **Table of Contents**

1. Introduction
2. Export Overview
3. When to Use It vs Not Use It
4. Mental Model
5. Quick Start
6. Early Gotchas That Matter
7. Summary

---

### **1. Introduction**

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

### **2. Export Overview**

This module has one public export.

| Export  | Type  | Purpose                                                                                                                                       | Stable?         |
| ------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `Model` | Class | Base class for ORM-style models with query-builder entry points, relationship helpers, serialization helpers, and raw collection passthroughs | ✅ Public export |

`Model` is re-exported from RawMongo’s package entrypoint, so it is part of the intended public API surface. 

#### **Important Internal Machinery Introduced in This File**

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

### **3. When to Use It vs Not Use It**

#### **Use `Model` when you want…**

| Scenario                            | Why `Model` fits                                                                                                                                              |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| document-centric CRUD               | `create()`, instance `save()`, `delete()`, `fill()`, `toJSON()`                                                                                               |
| hydrated query results              | `query()` injects the model class into `QueryBuilder`, so methods like `get()`, `first()`, `find(id)`, `paginate()`, and `lazy()` can produce model instances |
| relationship query starters         | `hasMany()`, `belongsTo()`, `belongsToMany()`, `hasManyThrough()`, `morphMany()`, `morphTo()`                                                                 |
| optional schema validation/defaults | instance `validate()` delegates to `Validator.validate()` when `schema` is defined                                                                            |
| easy escape hatches                 | `native()` returns the raw `Collection`, and many static methods proxy directly to collection-level APIs                                                      |

`Model` is a strong choice when your application code wants a single class to represent storage location, validation entry point, relation helpers, and query starting point.   

#### **Do not use `Model` as your default choice when…**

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

### **4. Mental Model**

#### **4.1 Think of `Model` as three layers in one class**

##### **Layer A — Instance wrapper around a document**

An instance stores its live document in `this._doc` and mirrors `_id` in `this._id`. Instance methods such as `get()`, `set()`, `fill()`, `save()`, `delete()`, `toJSON()`, and relationship helpers operate from that state. 

##### **Layer B — Static query factory**

Static methods `query()`, `where()`, `select()`, `orderBy()`, and `first()` create a `QueryBuilder` that knows:

* which `Collection` to query
* which model class should be used for hydration
* which cache engine should be passed through

That is how `User.query().get()` returns `User[]` instead of plain documents.  

##### **Layer C — Static collection proxy**

A large part of the class forwards directly to the underlying `Collection`: indexes, stats, raw CRUD, sharding helpers, validation commands, Atlas Search index helpers, and management commands. Some of these return raw driver results, and some hydrate back into model instances only in the dedicated hydrated helper variants. 

#### **4.2 Lifecycle and state**

##### **Class-level shared state**

| State                 | Scope                             | Meaning                                               |
| --------------------- | --------------------------------- | ----------------------------------------------------- |
| `_client`             | base class or subclass            | the client used to resolve `db().collection()`        |
| `_cache`              | base class or subclass            | cache engine later injected into `QueryBuilder`       |
| `_clientEpoch`        | global across the model hierarchy | invalidation counter for cached collection handles    |
| `_registry`           | global across subclasses          | explicit name → model mapping for polymorphic lookup  |
| `_dynamicMorphModels` | global across subclasses          | fallback model-class cache for unresolved morph types |

##### **Instance-level state**

| State  | Meaning                                              |
| ------ | ---------------------------------------------------- |
| `_doc` | the current wrapped document                         |
| `_id`  | mirror of `_doc._id`, kept in sync in selected paths |

##### **Collection-handle cache**

`_collection()` resolves `client.db(dbName).collection(collectionName)` and caches it per subclass, keyed by current client epoch, client identity, db name, and collection name. Any `setClient()` call bumps the global epoch so those caches invalidate without scanning all subclasses. 

#### **4.3 Where the default database comes from**

`Model` itself does not connect. It expects a client to have been assigned already. The most important integration point is `MongoClient.connect()`, which automatically calls `Model.setClient(this)` and sets `Model._dbName` from the connection string path (or `"test"` when no path is present). That is why most normal app code can define subclasses and start querying immediately after connecting the client. 

#### **4.4 Flow diagram**

```text picker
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

#### **4.5 Hydrated vs raw is a core rule**

This is one of the most important things to understand early.

| API                                     | Returns                       |
| --------------------------------------- | ----------------------------- |
| `User.query().get()`                    | hydrated `User[]`             |
| `User.first()`                          | hydrated `User \| null`       |
| `User.findById(id)`                     | hydrated `User \| null`       |
| `User.findBy(field, value)`             | hydrated `User \| null`       |
| `User.findAllBy(field, value)`          | hydrated `User[]`             |
| `User.random()`, `latest()`, `oldest()` | hydrated `User[]`             |
| `User.find(id)`                         | hydrated `User \| null`       |
| `User.find(filter)`                     | raw `FindCursor`              |
| `User.findOne(filter)`                  | raw document                  |
| `User.updateOne(...)`                   | raw update result             |
| `User.findOneAndUpdate(...)`            | raw document/result semantics |
| `User.findOneAndUpdateModel(...)`       | hydrated `User \| null`       |

This design is deliberate. `Model` does not normalize everything into model instances; it preserves native driver behavior in many static passthroughs and offers separate hydrated convenience helpers where the file explicitly implements them. 

#### **4.6 Relationships are query starters, not eager loaders**

With one exception, relationship helpers return a `QueryBuilder`, not fetched data.

* `hasMany()`
* `hasOne()`
* `belongsTo()`
* `belongsToMany()`
* `belongsToManyInverse()`
* `hasManyThrough()`
* `morphMany()`

all produce query builders. Only `morphTo()` is async and actually performs a lookup. Also, `hasOne()` is just an alias to `hasMany()` in this file, so it still returns a builder rather than a single fetched model.  

#### **4.7 Polymorphic resolution**

For `morphTo(name)`:

1. the instance reads `${name}_id` and `${name}_type`
2. it first tries `Model.resolve(type)` against the explicit registry
3. if not found, it builds a fallback dynamic subclass whose `collectionName` is `type.toLowerCase() + "s"`
4. it caches that dynamic class in `_dynamicMorphModels`
5. it runs `Related.query().find(id)`

That means explicit registration is safer when a related model uses a custom `collectionName`, but the fallback still works for simple class-name-to-plural-collection conventions. 

---

### **5. Quick Start**

#### **5.1 Smallest useful model**

```js picker
import { MongoClient, Model } from "#rawmongoo";

class User extends Model {
  static get schema() {
    return {
      email: { type: String, required: true },
      role: { type: String, default: "user" },
    };
  }
}

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

const user = await User.create({ email: "ada@example.com" });

console.log(user instanceof User); // true
console.log(user.get("role"));     // "user"
console.log(user.toJSON());        // shallow plain object copy
```

##### **Expected behavior**

* `MongoClient.connect()` wires the active client into `Model` automatically.
* `User` defaults to the `"users"` collection because the class name is `User`.
* `create()` instantiates `User`, calls instance `save()`, validates with `Validator`, applies the schema default for `role`, inserts the document, and returns the same hydrated instance.   

#### **5.2 Querying as models**

```js picker
const firstUser = await User.where("role", "user").orderBy("_id", "desc").first();

if (firstUser) {
  console.log(firstUser.get("email"));
}
```

This path goes through `QueryBuilder`, not the raw driver cursor API. Because `User.query()` injects the model class into the builder, `first()` hydrates the result into a `User` instance.  

#### **5.3 Native escape hatch**

```js picker
// Raw cursor path
const cursor = User.find({ role: "user" });
const docs = await cursor.toArray();

// Raw collection path
const collection = User.native();
await collection.createIndex({ email: 1 }, { unique: true });
```

Use this when you want driver-style behavior. `find(filter)` returns a raw `FindCursor`, and `native()` returns the underlying raw `Collection`. 

> **Tip**
> If you already have a client but did not obtain it through `MongoClient.connect()`, call `Model.setClient(client)` yourself before using model subclasses. Otherwise `_resolveClient()` throws:
> `Database client not set. Call Model.setClient(client).` 

---

### **6. Early Gotchas That Matter**

| Behavior                                           | Runtime truth                                                                                                                        |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `Model.defaults`                                   | Present on the base class, but not consumed by `create()` or `save()`                                                                |
| instance `validate()` vs static `Model.validate()` | different APIs; one validates a document against `schema`, the other proxies the collection `validate` command                       |
| `find()`                                           | overloaded: ID/string → hydrated lookup, filter object → raw cursor                                                                  |
| `findOne()`                                        | raw document, not model hydration                                                                                                    |
| `hasOne()`                                         | alias of `hasMany()`; returns a builder, not a fetched single model                                                                  |
| `save()` on existing `_id`                         | updates by `$set` of all current non-`_id` fields; no dirty tracking                                                                 |
| constructor input object                           | wrapped directly as `_doc`; mutators can change it in place, and insert may assign `_id`                                             |
| query caching                                      | `setCache()` only supplies a cache engine to `QueryBuilder`; actual caching happens only if the builder later uses `.cache(seconds)` |

Every item in that table is visible in the runtime code and worth understanding before you rely on `Model` as an application boundary.   

---

### **7. Summary**

`Model` is RawMongo’s hybrid ORM surface: a subclassable document wrapper, a `QueryBuilder` entry point, and a collection proxy in one class. Its design goal is not to hide MongoDB, but to make the common model workflow shorter while preserving raw access when needed. The key ideas to carry into the next chapter are these:

* models are optional wrappers over a real `Collection`
* hydration is explicit and uneven by design
* validation is opt-in and delegated to `Validator`
* relationship helpers mostly start queries rather than execute them
* client wiring and default-db wiring usually come from `MongoClient.connect()`
* caching, polymorphic registries, and collection-handle caches are shared static concerns, not per-instance state

The next chapter should dive into the internal architecture and full public surface in more detail.



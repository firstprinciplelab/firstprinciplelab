# **RawMongo — Model / model.js Documentation**

## **CHAPTER 2 — Class Anatomy & Core API Surface**

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter maps the exact shape of `Model` as implemented in `model.js`: its shared static state, instance state, subclass hooks, public member inventory, and the core methods that make the class work. The goal here is to make the class predictable before later chapters go deeper into CRUD, relationships, and collection passthrough behavior.

# **1. What `Model` Is Structurally**

At runtime, `Model` is one exported class with five responsibilities:

```text
Model
├─ static global wiring
│  ├─ client selection
│  ├─ cache selection
│  ├─ polymorphic registry
│  └─ collection-handle caching
├─ subclass hooks
│  ├─ schema
│  ├─ defaults
│  ├─ collectionName
│  ├─ hidden   (convention)
│  └─ appends  (convention)
├─ instance document wrapper
│  ├─ _doc
│  ├─ _id mirror
│  ├─ get/set/fill
│  └─ toJSON/toObject
├─ relationship helpers
│  ├─ hasMany / belongsTo / morphTo / ...
│  └─ QueryBuilder-based relation queries
└─ static collection proxy surface
   ├─ hydrated lookup helpers
   ├─ raw CRUD pass-throughs
   ├─ indexes / stats / management
   ├─ sharding helpers
   └─ Atlas Search helpers
```

`Model` does **not** extend `EventEmitter`, does **not** implement lifecycle hooks, and does **not** define transparent property proxies such as `user.email`. The base API is centered around `this._doc`, `get()`, `set()`, `fill()`, `save()`, and static query/collection helpers.

---

# **2. Export Overview**

| Export  | Type  | Purpose                                                                                                              | Stable?         |
| ------- | ----- | -------------------------------------------------------------------------------------------------------------------- | --------------- |
| `Model` | Class | ORM-style base class for model instances, query entry points, relationship helpers, and raw collection proxy methods | ✅ Public export |

`Model` is re-exported from the package entrypoint, so it is part of RawMongo’s intended public ORM surface.

---

# **3. Runtime State**

## **3.1 Shared static state**

These members are class-level state, shared either globally or per subclass depending on how they are accessed.

| State                 | Kind                                        | Purpose                                                  | Default                         | Stable?                                                      |
| --------------------- | ------------------------------------------- | -------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------ |
| `_client`             | static property                             | Client override for the receiving class                  | `null`                          | Internal but user-relevant                                   |
| `_cache`              | static property                             | Cache engine override for the receiving class            | `null`                          | Internal but user-relevant                                   |
| `_clientEpoch`        | static property                             | Global invalidation counter for collection-handle caches | `0`                             | Internal                                                     |
| `_registry`           | static `Map`                                | Global polymorphic type registry (`type -> ModelClass`)  | empty `Map`                     | Internal but user-relevant                                   |
| `_dynamicMorphModels` | static `Map`                                | Cache of fallback dynamic morph model classes            | empty `Map`                     | Internal                                                     |
| `_dbName`             | static property, read but not declared here | Database name used when resolving `client.db(dbName)`    | unset until assigned externally | Internal but user-relevant                                   |
| `schema`              | static getter                               | Optional validation schema hook                          | `null`                          | ✅ Public subclass hook                                       |
| `defaults`            | static getter                               | Optional defaults hook                                   | `null`                          | ⚠️ Public-looking, but unused by `model.js` persistence flow |
| `collectionName`      | static getter                               | Default collection naming hook                           | `this.name.toLowerCase() + "s"` | ✅ Public subclass hook                                       |

## **3.2 Instance state**

| State  | Kind              | Purpose                          | Notes                                              |
| ------ | ----------------- | -------------------------------- | -------------------------------------------------- |
| `_doc` | instance property | Wrapped source document          | Initially assigned directly from constructor input |
| `_id`  | instance property | Convenience mirror of `_doc._id` | Kept in sync only in selected paths                |

> **Warning**
> The constructor stores the incoming object by reference. That means `new User(data)` initially wraps the exact same object in `this._doc`. Later, instance validation may replace `_doc` with a shallow clone, but direct input retention is the starting behavior.

## **3.3 Subclass conventions consumed by the base class**

These are not declared as getters on `Model`, but the class reads them when present.

| Convention | Kind                    | Default behavior when absent | Used by    | Effect                                       |
| ---------- | ----------------------- | ---------------------------- | ---------- | -------------------------------------------- |
| `hidden`   | static array convention | treated as empty             | `toJSON()` | removes named fields from serialized output  |
| `appends`  | static array convention | treated as empty             | `toJSON()` | adds computed fields by calling `get(field)` |

> **Note**
> `hidden` and `appends` are conventions, not formal base-class accessors. They work because `toJSON()` reads `this.constructor.hidden` and `this.constructor.appends` directly.

---

# **4. Public API Surface Map**

This section is the class inventory. Later chapters will expand the behavioral details of the larger CRUD and relationship groups.

## **4.1 Core static hooks and query entry points**

| Member                                  | Kind                | Purpose                                                | Returns                 | Notes                                                        |
| --------------------------------------- | ------------------- | ------------------------------------------------------ | ----------------------- | ------------------------------------------------------------ |
| `setClient(client)`                     | static method       | Set the active client for this class                   | `void`                  | Also increments global client epoch                          |
| `setCache(cache)`                       | static method       | Set the cache engine for this class                    | `void`                  | Only injected into `QueryBuilder`; no cache use happens here |
| `register(modelClass, name?)`           | static method       | Register a model class for morph resolution            | `modelClass`            | Uses `modelClass.name` by default                            |
| `registerAs(name, modelClass)`          | static method       | Register a model class under an explicit morph name    | `modelClass`            | Throws when `name` or `modelClass` is missing                |
| `resolve(name)`                         | static method       | Resolve a registered morph type                        | `ModelClass \| null`    | Returns `null` for missing names                             |
| `schema`                                | static getter       | Validation schema hook                                 | `object \| null`        | Default is schemaless                                        |
| `defaults`                              | static getter       | Defaults hook                                          | `any \| null`           | Present, but not consumed by `create()` or `save()`          |
| `collectionName`                        | static getter       | Collection naming hook                                 | `string`                | Default is simple lowercase-plus-`s`                         |
| `native()`                              | static method       | Raw `Collection` escape hatch                          | `Collection`            | Uses cached collection resolution                            |
| `clearCaches(options = {})`             | static method       | Clear per-class caches, optionally shared morph caches | `void`                  | `options.global === true` also clears shared maps            |
| `query()`                               | static method       | Create a `QueryBuilder` for this model                 | `QueryBuilder`          | Injects collection, model class, cache engine                |
| `where(...args)`                        | static method       | QueryBuilder shortcut                                  | `QueryBuilder`          | Equivalent to `query().where(...)`                           |
| `select(...args)`                       | static method       | QueryBuilder shortcut                                  | `QueryBuilder`          | Equivalent to `query().select(...)`                          |
| `orderBy(...args)`                      | static method       | QueryBuilder shortcut                                  | `QueryBuilder`          | Equivalent to `query().orderBy(...)`                         |
| `first()`                               | static method       | QueryBuilder shortcut                                  | `Promise<this \| null>` | Equivalent to `query().first()`                              |
| `create(attributes = {}, options = {})` | static async method | Instantiate and save a model                           | `Promise<this>`         | Returns the hydrated instance                                |

## **4.2 Core instance document APIs**

| Member                   | Kind                  | Purpose                               | Returns         | Notes                                                                    |
| ------------------------ | --------------------- | ------------------------------------- | --------------- | ------------------------------------------------------------------------ |
| `constructor(data = {})` | constructor           | Wrap incoming document data           | instance        | Also auto-registers subclass for morph lookups on first instantiation    |
| `validate()`             | instance method       | Apply schema validation/defaults      | `void`          | Replaces `_doc` with `Validator.validate(...)` result when schema exists |
| `save(options = {})`     | instance async method | Insert or update the wrapped document | `Promise<this>` | Update path uses `$set` for all non-`_id` fields                         |
| `delete(options = {})`   | instance async method | Delete by current `_doc._id`          | `Promise<void>` | Does nothing when `_id` is absent                                        |
| `get(key)`               | instance method       | Read a field, accessor-aware          | field value     | Calls `get{Studly}Attribute()` when present                              |
| `set(key, value)`        | instance method       | Write a field, mutator-aware          | `this`          | Calls `set{Studly}Attribute()` when present                              |
| `fill(attributes = {})`  | instance method       | Mass-assign multiple fields           | `this`          | Calls `set()` for each enumerable key                                    |
| `toJSON()`               | instance method       | Serialize to plain object             | `object`        | Shallow clone, applies `appends`, removes `hidden`                       |
| `toObject()`             | instance method       | Alias for `toJSON()`                  | `object`        | Semantic alias only                                                      |

## **4.3 Relationship helpers**

| Member                                                                   | Kind                  | Purpose                                 | Returns                  | Notes                                                         |
| ------------------------------------------------------------------------ | --------------------- | --------------------------------------- | ------------------------ | ------------------------------------------------------------- |
| `hasMany(RelatedModel, foreignKey?, localKey?)`                          | instance method       | Child relation query                    | `QueryBuilder`           | Default foreign key is current model name lowercased + `_id`  |
| `hasOne(RelatedModel, foreignKey?, localKey?)`                           | instance method       | Single-child relation starter           | `QueryBuilder`           | Currently just delegates to `hasMany()`                       |
| `belongsTo(RelatedModel, foreignKey?, ownerKey?)`                        | instance method       | Parent relation query                   | `QueryBuilder`           | Default foreign key is related model name lowercased + `_id`  |
| `belongsToMany(RelatedModel, foreignKey?, relatedKey?)`                  | instance method       | Array-of-ids relation query             | `QueryBuilder`           | Default foreign key is related model name lowercased + `_ids` |
| `belongsToManyInverse(RelatedModel, foreignKey?)`                        | instance method       | Inverse array-membership relation query | `QueryBuilder`           | Relies on Mongo array-equality match semantics                |
| `hasManyThrough(RelatedModel, IntermediateModel, firstKey?, secondKey?)` | instance method       | Aggregation-based through relation      | `QueryBuilder`           | Manually switches builder into aggregation mode               |
| `morphMany(RelatedModel, name)`                                          | instance method       | Morph child query                       | `QueryBuilder`           | Uses current constructor name as morph type                   |
| `morphTo(name)`                                                          | instance async method | Resolve polymorphic parent              | `Promise<Model \| null>` | Uses registry first, dynamic fallback second                  |

## **4.4 Hydrated lookup helpers**

| Member                                   | Kind                | Purpose                             | Returns                 | Notes                                       |
| ---------------------------------------- | ------------------- | ----------------------------------- | ----------------------- | ------------------------------------------- |
| `findById(id, options = {})`             | static async method | Find one by `_id` and hydrate       | `Promise<this \| null>` | Uses collection helper then `_hydrateOne()` |
| `findBy(field, value, options = {})`     | static async method | Find one by field and hydrate       | `Promise<this \| null>` | Hydrated wrapper                            |
| `findAllBy(field, value, options = {})`  | static async method | Find many by field and hydrate      | `Promise<this[]>`       | Hydrated wrapper                            |
| `findByEmail(email, options = {})`       | static async method | Find one by `email` and hydrate     | `Promise<this \| null>` | Convenience helper                          |
| `findByUsername(username, options = {})` | static async method | Find one by `username` and hydrate  | `Promise<this \| null>` | Convenience helper                          |
| `exists(filter = {})`                    | static async method | Existence check                     | `Promise<boolean>`      | Raw boolean, not hydration                  |
| `pluck(field, filter = {})`              | static async method | Extract field values                | `Promise<any[]>`        | Delegates to collection helper              |
| `random(size = 1)`                       | static async method | Sample random documents and hydrate | `Promise<this[]>`       | Uses collection `$sample` helper            |
| `latest(limit = 1)`                      | static async method | Newest-by-`_id` helper              | `Promise<this[]>`       | Hydrated wrapper                            |
| `oldest(limit = 1)`                      | static async method | Oldest-by-`_id` helper              | `Promise<this[]>`       | Hydrated wrapper                            |
| `chunk(size, callback)`                  | static async method | Chunked iteration with hydration    | `Promise<void>`         | Callback receives model instances           |

## **4.5 Raw CRUD and query pass-throughs**

| Member                                            | Kind                | Purpose                      | Returns                                     | Notes                                                        |
| ------------------------------------------------- | ------------------- | ---------------------------- | ------------------------------------------- | ------------------------------------------------------------ |
| `insertOne(doc, options)`                         | static async method | Raw insert one               | raw insert result                           | No model hydration                                           |
| `insertMany(docs, options)`                       | static async method | Raw insert many              | raw insert result                           | No model hydration                                           |
| `find(arg, options)`                              | static method       | Universal find               | `Promise<this \| null>` or raw `FindCursor` | String / `ObjectId` means ORM mode; object means driver mode |
| `findOne(filter, options)`                        | static async method | Raw single-document lookup   | raw document                                | Not hydrated                                                 |
| `estimatedDocumentCount(options)`                 | static async method | Count via collection helper  | `Promise<number>`                           | Raw numeric result                                           |
| `countDocuments(filter, options)`                 | static async method | Raw count                    | `Promise<number>`                           | Raw numeric result                                           |
| `aggregate(pipeline, options)`                    | static method       | Raw aggregation cursor       | `AggregationCursor`                         | Not hydrated                                                 |
| `updateOne(filter, update, options)`              | static async method | Raw update one               | raw update result                           | Pass-through                                                 |
| `updateMany(filter, update, options)`             | static async method | Raw update many              | raw update result                           | Pass-through                                                 |
| `replaceOne(filter, replacement, options)`        | static async method | Raw replace one              | raw replace result                          | Pass-through                                                 |
| `findOneAndUpdate(filter, update, options)`       | static async method | Raw atomic update            | raw document or metadata result             | Depends on underlying collection options                     |
| `findOneAndReplace(filter, replacement, options)` | static async method | Raw atomic replace           | raw document or metadata result             | Pass-through                                                 |
| `deleteOne(filter, options)`                      | static async method | Raw delete one               | raw delete result                           | Pass-through                                                 |
| `deleteMany(filter, options)`                     | static async method | Raw delete many              | raw delete result                           | Pass-through                                                 |
| `findOneAndDelete(filter, options)`               | static async method | Raw atomic delete            | raw document or metadata result             | Pass-through                                                 |
| `findOneAndUpdateModel(filter, update, options)`  | static async method | Atomic update with hydration | `Promise<this \| null>`                     | Wraps raw result with `_hydrateOne()`                        |
| `findOneAndDeleteModel(filter, options)`          | static async method | Atomic delete with hydration | `Promise<this \| null>`                     | Wraps raw result with `_hydrateOne()`                        |

## **4.6 Indexes, search, stats, management, and shell-style helpers**

| Member                                  | Kind                | Purpose                           | Returns                                          | Notes                                                |   |     |
| --------------------------------------- | ------------------- | --------------------------------- | ------------------------------------------------ | ---------------------------------------------------- | - | --- |
| `createIndex(keySpec, options)`         | static async method | Create one index                  | collection/db command result                     | No normalization in `Model`                          |   |     |
| `createIndexes(indexSpecs, options)`    | static async method | Create many indexes               | collection/db command result                     | Pass-through                                         |   |     |
| `dropIndex(indexName)`                  | static async method | Drop one index                    | command result                                   | Pass-through                                         |   |     |
| `dropIndexes(options)`                  | static async method | Drop all indexes                  | command result                                   | Pass-through                                         |   |     |
| `getIndexes()`                          | static async method | List indexes                      | `Promise<any[]>`                                 | Alias behavior comes from `Collection`               |   |     |
| `listIndexes()`                         | static async method | List indexes                      | `Promise<any[]>`                                 | Raw list                                             |   |     |
| `reIndex()`                             | static async method | Rebuild indexes                   | command result                                   | Pass-through                                         |   |     |
| `hideIndex(indexName)`                  | static async method | Hide index                        | command result                                   | Pass-through                                         |   |     |
| `unhideIndex(indexName)`                | static async method | Unhide index                      | command result                                   | Pass-through                                         |   |     |
| `distinct(key, filter, options)`        | static async method | Distinct values                   | `Promise<any[]>`                                 | Collection returns `res.values                       |   | []` |
| `watch(pipeline, options)`              | static method       | Open change stream                | `ChangeStream`                                   | Raw change stream, not model-specific events         |   |     |
| `bulkWrite(operations, options)`        | static async method | Bulk operations                   | bulk result object                               | Pass-through to collection bulk adapter              |   |     |
| `stats(options)`                        | static async method | Collection stats                  | stats object                                     | Pass-through                                         |   |     |
| `dataSize()`                            | static async method | Stats helper                      | `Promise<number>`                                | Derived from stats                                   |   |     |
| `storageSize()`                         | static async method | Stats helper                      | `Promise<number>`                                | Derived from stats                                   |   |     |
| `totalIndexSize()`                      | static async method | Stats helper                      | `Promise<number>`                                | Derived from stats                                   |   |     |
| `totalSize()`                           | static async method | Stats helper                      | `Promise<number>`                                | Derived from stats                                   |   |     |
| `isCapped()`                            | static async method | Capped collection check           | `Promise<boolean>`                               | Derived from stats                                   |   |     |
| `latencyStats(options)`                 | static async method | Latency stats helper              | aggregation array                                | Collection returns `.toArray()`                      |   |     |
| `validate(options)`                     | static async method | Run collection validation command | command result                                   | Not the same as instance `validate()`                |   |     |
| `renameCollection(newName, dropTarget)` | static async method | Rename collection                 | command result                                   | Pass-through                                         |   |     |
| `drop()`                                | static async method | Drop collection                   | command result                                   | Pass-through                                         |   |     |
| `mapReduce(map, reduce, options)`       | static async method | Run map-reduce                    | command result                                   | Pass-through                                         |   |     |
| `explain(verbosity)`                    | static method       | Build explain helper object       | explain wrapper                                  | Returned object exposes `find`, `aggregate`, `count` |   |     |
| `getShardDistribution()`                | static async method | Shard distribution helper         | shard info or message                            | Pass-through                                         |   |     |
| `getShardVersion()`                     | static async method | Shard version command             | command result                                   | Pass-through                                         |   |     |
| `analyzeShardKey(key)`                  | static async method | Analyze shard key                 | command result                                   | Pass-through                                         |   |     |
| `configureQueryAnalyzer(options)`       | static async method | Configure query analyzer          | command result                                   | Pass-through                                         |   |     |
| `count(filter, options)`                | static async method | Legacy count helper               | `Promise<number>`                                | Marked legacy/deprecated group                       |   |     |
| `remove(filter, options)`               | static async method | Legacy delete helper              | delete result                                    | Marked legacy/deprecated group                       |   |     |
| `findAndModify(options)`                | static async method | Legacy atomic command             | command result                                   | Marked legacy/deprecated group                       |   |     |
| `createSearchIndex(description)`        | static async method | Create one Atlas Search index     | `Promise<string>` or collection-defined result   | Pass-through from collection helper                  |   |     |
| `createSearchIndexes(descriptions)`     | static async method | Create many Atlas Search indexes  | `Promise<string[]>` or collection-defined result | Pass-through                                         |   |     |
| `dropSearchIndex(name)`                 | static async method | Drop Atlas Search index           | command result                                   | Pass-through                                         |   |     |
| `updateSearchIndex(name, definition)`   | static async method | Update Atlas Search index         | command result                                   | Pass-through                                         |   |     |
| `listSearchIndexes(options = {})`       | static async method | List Atlas Search indexes         | `Promise<any[]>`                                 | Collection uses `$listSearchIndexes`                 |   |     |

---

# **5. Foundational API Reference**

This section covers the methods that define how the class is wired and how subclasses participate in the model layer.

## **5.1 `constructor(data = {})`**

### **What it does**

Creates a model instance, stores the incoming document in `_doc`, mirrors `_doc._id` into `_id`, and opportunistically auto-registers the subclass in the global morph registry.

### **Why it exists**

This is the base wrapper that turns a plain MongoDB document into a model instance without heavy initialization.

### **Signature**

```js
new ModelSubclass(data = {})
```

| Aspect              | Details                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------ |
| Parameters          | `data`: initial document object, default `{}`                                                    |
| Returns             | instance of the receiving subclass                                                               |
| Side effects        | may add the subclass to `Model._registry` the first time an instance of that subclass is created |
| State changes       | `this._doc = data`; `this._id = data?._id ?? null`                                               |
| Throws / errors     | none directly in the constructor                                                                 |
| Cleanup / lifecycle | no cleanup logic                                                                                 |
| Runtime environment | can be used before a client is connected; DB access is not required until save/query methods run |

```js
class User extends Model {}

const raw = { email: "ada@example.com" };
const user = new User(raw);

console.log(user._doc === raw); // true
console.log(user._id);          // null
```

> **Note**
> Auto-registration happens only when an instance is created. Merely defining `class User extends Model {}` does not add it to the morph registry.

---

## **5.2 `static setClient(client)`**

### **What it does**

Assigns the client for the receiving class and increments the global client epoch.

### **Why it exists**

`Model` itself does not connect to MongoDB. It needs a connected client to resolve `db().collection()` for every subclass.

### **Signature**

```js
Model.setClient(client)
Subclass.setClient(client)
```

| Aspect              | Details                                                                                |
| ------------------- | -------------------------------------------------------------------------------------- |
| Parameters          | `client`: object later used as `client.db(dbName).collection(collectionName)`          |
| Returns             | `void`                                                                                 |
| Side effects        | updates `this._client`; increments `Model._clientEpoch`                                |
| State changes       | invalidates cached collection handles across the model hierarchy because epoch changes |
| Throws / errors     | none in this method                                                                    |
| Cleanup / lifecycle | no cleanup; it only changes future resolution behavior                                 |
| Runtime environment | requires a compatible RawMongo client object for later use                             |

```js
const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
Model.setClient(client);
```

> **Tip**
> Normal applications usually do not call this manually after `MongoClient.connect()`, because `connect()` already calls `Model.setClient(this)` automatically.

---

## **5.3 `static setCache(cache)`**

### **What it does**

Stores a cache engine on the receiving class.

### **Why it exists**

`query()` injects the current cache engine into `QueryBuilder`, which can later use it when `.cache(seconds)` is called.

### **Signature**

```js
Model.setCache(cache)
Subclass.setCache(cache)
```

| Aspect              | Details                                         |
| ------------------- | ----------------------------------------------- |
| Parameters          | `cache`: any object stored as-is                |
| Returns             | `void`                                          |
| Side effects        | sets `this._cache`                              |
| State changes       | changes future `query()` cache-engine injection |
| Throws / errors     | none in this method                             |
| Cleanup / lifecycle | none                                            |
| Runtime environment | no client required just to set cache            |

```js
Model.setCache(appCache);
Report.setCache(reportCache); // subclass override
```

> **Warning**
> `setCache()` does not perform caching by itself. It only stores a cache object. Actual query caching happens only if the later `QueryBuilder` call chain uses `.cache(seconds)`.

---

## **5.4 `register()`, `registerAs()`, and `resolve()`**

### **What they do**

These methods manage the global morph-type registry used by `morphTo()`.

### **Why they exist**

Polymorphic relations need a reliable mapping from a stored type string to a real model class, especially when the related model overrides `collectionName`.

### **Signatures**

```js
Model.register(modelClass, name = modelClass?.name)
Model.registerAs(name, modelClass)
Model.resolve(name)
```

| Method         | Parameters                    | Returns              | Throws                                               | Important behavior               |
| -------------- | ----------------------------- | -------------------- | ---------------------------------------------------- | -------------------------------- |
| `register()`   | `modelClass`, optional `name` | `modelClass`         | throws if `modelClass` exists but has no usable name | no-op when `modelClass` is falsy |
| `registerAs()` | `name`, `modelClass`          | `modelClass`         | throws when `name` or `modelClass` is missing        | always uses explicit alias       |
| `resolve()`    | `name`                        | `ModelClass \| null` | none                                                 | returns `null` for missing names |

```js
Model.register(User);          // registers "User"
Model.registerAs("User", User);
const Related = Model.resolve("User");
```

> **Tip**
> Explicit registration is the safest boot-time pattern for polymorphic relations when a model uses a custom `collectionName`.

---

## **5.5 Subclass hooks: `schema`, `defaults`, and `collectionName`**

### **What they do**

These are the primary built-in subclass extension points.

### **Why they exist**

They let a subclass define validation rules and collection naming without modifying the base class.

### **Signatures**

```js
static get schema()
static get defaults()
static get collectionName()
```

| Hook             | Default                         | Used by                                             | Confirmed behavior                                        |
| ---------------- | ------------------------------- | --------------------------------------------------- | --------------------------------------------------------- |
| `schema`         | `null`                          | instance `validate()`                               | when truthy, `Validator.validate(this._doc, schema)` runs |
| `defaults`       | `null`                          | not consumed by `create()` or `save()` in this file | present but inert in this module’s persistence path       |
| `collectionName` | `this.name.toLowerCase() + "s"` | `_collection()`                                     | default is simple lowercase plus `"s"`                    |

```js
class User extends Model {
  static get schema() {
    return {
      email: { type: String, required: true },
      role: { type: String, default: "user" },
    };
  }

  static get collectionName() {
    return "app_users";
  }
}
```

> **Warning**
> The default `collectionName` rule is very simple. `BlogPost` becomes `blogposts`, not `blog_posts`, and there is no irregular pluralization.

> **Warning**
> `static get defaults()` exists on the class, but `model.js` does not read it during `create()` or `save()`. Defaults that actually apply in the current implementation come from `schema` rules handled by `Validator`.

---

## **5.6 `static native()`**

### **What it does**

Returns the raw resolved `Collection` for the receiving model class.

### **Why it exists**

It is the escape hatch for direct driver-style work when the model layer is too high-level.

### **Signature**

```js
ModelSubclass.native()
```

| Aspect              | Details                                                                                |
| ------------------- | -------------------------------------------------------------------------------------- |
| Returns             | raw `Collection`                                                                       |
| Side effects        | none beyond collection resolution / cache fill                                         |
| Throws / errors     | indirectly throws if no client is set, because collection resolution requires a client |
| Cleanup / lifecycle | none                                                                                   |
| Runtime environment | requires a configured client before use                                                |

```js
const users = User.native();
await users.createIndex({ email: 1 }, { unique: true });
```

---

## **5.7 `static clearCaches(options = {})`**

### **What it does**

Clears per-class hot-path caches and optionally clears the shared morph caches.

### **Why it exists**

It is useful for tests, dynamic subclass mutation, or cache invalidation when accessor metadata or collection handles should be recomputed.

### **Signature**

```js
ModelSubclass.clearCaches(options = {})
```

| Aspect              | Details                                                                                         |
| ------------------- | ----------------------------------------------------------------------------------------------- |
| Parameters          | `options.global === true` additionally clears `Model._registry` and `Model._dynamicMorphModels` |
| Returns             | `void`                                                                                          |
| Side effects        | clears `kCollectionCache` and `kAttrMetaCache` on the receiving class                           |
| Throws / errors     | none                                                                                            |
| Cleanup / lifecycle | cache-only cleanup; does not close clients or release external resources                        |
| Runtime environment | no client required                                                                              |

```js
User.clearCaches();
Model.clearCaches({ global: true });
```

> **Warning**
> Global cache clearing empties the shared registry maps, but it does **not** reset the internal per-class registration sentinel used by constructor auto-registration. In the current implementation, previously auto-registered classes will not automatically repopulate the registry after a global clear unless you call `Model.register(...)` or `Model.registerAs(...)` again.

---

## **5.8 `query()`, `where()`, `select()`, `orderBy()`, and `first()`**

### **What they do**

These create or shortcut into a `QueryBuilder` bound to the model’s resolved collection, model class, and cache engine.

### **Why they exist**

They make the model class itself the main entry point for fluent query composition and hydrated read operations.

### **Signatures**

```js
ModelSubclass.query()
ModelSubclass.where(...args)
ModelSubclass.select(...args)
ModelSubclass.orderBy(...args)
ModelSubclass.first()
```

| Method             | Returns                 | Notes                                |
| ------------------ | ----------------------- | ------------------------------------ |
| `query()`          | `QueryBuilder`          | fresh builder each call              |
| `where(...args)`   | `QueryBuilder`          | shorthand for `query().where(...)`   |
| `select(...args)`  | `QueryBuilder`          | shorthand for `query().select(...)`  |
| `orderBy(...args)` | `QueryBuilder`          | shorthand for `query().orderBy(...)` |
| `first()`          | `Promise<this \| null>` | shorthand for `query().first()`      |

```js
const user = await User.where("email", "ada@example.com").first();
```

> **Note**
> `first()` is a query-builder shortcut, not a raw collection shortcut. It resolves through `QueryBuilder`, which is where hydration occurs.

---

# **6. Instance Access, Mutators, and Serialization Semantics**

## **6.1 Accessors and mutators**

`Model` uses a naming convention:

* `get("full_name")` looks for `getFullNameAttribute()`
* `set("password", value)` looks for `setPasswordAttribute(value)`

That resolution is based on the class-local `_studlyCase()` transform.

### **Confirmed behavior**

| Method                    | What it does                                                       | Important detail                                                   |
| ------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `get(key)`                | returns accessor result when getter exists, else raw `_doc[key]`   | getter receives the current stored raw value                       |
| `set(key, value)`         | calls mutator when setter exists, else assigns `_doc[key] = value` | mutator return value is ignored; it must mutate `this._doc` itself |
| `fill(attributes)`        | loops through keys and calls `set()`                               | chainable                                                          |
| `_id` handling in `set()` | syncs `this._id` after setting `_id`                               | only happens through `set("_id", ...)`                             |

```js
class User extends Model {
  getFullNameAttribute() {
    const first = this._doc.first_name ?? "";
    const last = this._doc.last_name ?? "";
    return `${first} ${last}`.trim();
  }

  setPasswordAttribute(value) {
    this._doc.password = String(value);
  }
}
```

> **Warning**
> Mutators must write into `this._doc` themselves. `setPasswordAttribute(value)` is not expected to return the transformed value.

## **6.2 Serialization**

`toJSON()` is shallow and convention-driven.

### **Confirmed behavior**

1. `this._doc` is shallow-cloned.
2. Every field listed in `appends` is computed with `get(field)` and written into the output.
3. Every field listed in `hidden` is deleted from the output.
4. `toObject()` simply calls `toJSON()`.

```js
class User extends Model {
  static hidden = ["password"];
  static appends = ["full_name"];

  getFullNameAttribute() {
    return `${this._doc.first_name} ${this._doc.last_name}`.trim();
  }
}
```

> **Note**
> Because serialization is shallow, nested arrays and objects are not deep-cloned.

> **Note**
> If the same field appears in both `appends` and `hidden`, the hidden pass runs after append creation, so the field is removed from the final serialized output.

---

# **7. Important Internal Machinery**

These members are essential to understanding how `Model` works, but they should not be treated as stable public API.

| Member                | Kind                          | What it does                                         | Why it matters                                        |
| --------------------- | ----------------------------- | ---------------------------------------------------- | ----------------------------------------------------- |
| `_cacheEngine()`      | static internal method        | resolves subclass cache override or global cache     | explains subclass-vs-global cache precedence          |
| `_resolveClient()`    | static internal method        | resolves subclass client override or global client   | throws when no client is available                    |
| `_resolveDbName()`    | static internal method        | returns `this._dbName`                               | explains DB-name binding behavior                     |
| `_collection()`       | static internal method        | resolves and caches raw collection handle            | hot-path collection resolution                        |
| `_getCollection()`    | instance internal method      | delegates to `this.constructor._collection()`        | used by instance CRUD                                 |
| `_getCollectionOLD()` | instance deprecated shim      | compatibility wrapper                                | not a preferred API                                   |
| `_studlyCase()`       | static internal method        | converts field names to accessor/mutator naming form | part of virtual attribute naming                      |
| `_attributeMeta()`    | static internal method        | caches getter/setter lookup by key                   | performance optimization with caveats                 |
| `_hydrateOne()`       | static internal method        | wraps one raw doc in a model instance                | used by hydrated lookup helpers                       |
| `_hydrateMany()`      | static internal method        | wraps many raw docs in model instances               | used by hydrated lookup helpers and builders          |
| `kCollectionCache`    | symbol-backed per-class cache | stores resolved collection handle metadata           | invalidated by client epoch or `clearCaches()`        |
| `kAttrMetaCache`      | symbol-backed per-class cache | stores accessor/mutator lookup metadata              | can become stale if accessors are changed dynamically |
| `kRegistered`         | symbol-backed sentinel        | prevents repeated constructor auto-registration      | explains global-clear caveat                          |

> **Warning**
> Accessor/mutator metadata is cached per class and key. If you add or change accessor methods at runtime, call `YourModel.clearCaches()` to flush stale attribute metadata.

---

# **8. Stability Boundaries**

## **8.1 Public API**

These are the stable-looking surfaces exposed by the exported class:

* non-underscore static helpers
* non-underscore instance methods
* static subclass hooks like `schema` and `collectionName`
* serialization conventions `hidden` and `appends`

## **8.2 Important internal machinery**

These are relied upon by the module but should be considered implementation details:

* `_collection()`
* `_resolveClient()`
* `_resolveDbName()`
* `_attributeMeta()`
* `_hydrateOne()` / `_hydrateMany()`
* symbol-keyed caches and sentinels

## **8.3 Not part of the stable API**

| Member / pattern                                                               | Why it is unstable                                                           |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| direct writes to `Model._dbName` or `Subclass._dbName`                         | read by the class, but no dedicated public setter exists in `model.js`       |
| direct mutation of `this._doc`                                                 | bypasses accessors, `_id` mirror synchronization, and explicit API semantics |
| `_getCollectionOLD()`                                                          | explicitly marked as deprecated shim                                         |
| relying on constructor auto-registration after `clearCaches({ global: true })` | current implementation does not repopulate the registry automatically        |
| patching accessors on live classes without clearing caches                     | lookup metadata is cached                                                    |

---

# **9. Practical Patterns for Subclasses**

## **9.1 A conventional model subclass**

```js
class User extends Model {
  static get collectionName() {
    return "users";
  }

  static get schema() {
    return {
      email: { type: String, required: true },
      first_name: String,
      last_name: String,
      role: { type: String, default: "user" },
      password: String,
    };
  }

  static hidden = ["password"];
  static appends = ["full_name"];

  getFullNameAttribute() {
    const first = this._doc.first_name ?? "";
    const last = this._doc.last_name ?? "";
    return `${first} ${last}`.trim();
  }

  setPasswordAttribute(value) {
    this._doc.password = String(value);
  }
}
```

This pattern is fully aligned with what the base class actually reads:

* `collectionName` controls collection resolution
* `schema` drives `validate()`
* `hidden` and `appends` drive `toJSON()`
* `get...Attribute()` and `set...Attribute()` drive `get()` / `set()`

## **9.2 Safe boot-time wiring for polymorphic models**

```js
await new MongoClient("mongodb://127.0.0.1:27017/app").connect();

Model.register(User);
Model.register(Post);
Model.register(Comment);
```

This avoids relying on constructor auto-registration and is the safest setup when polymorphic relations may target models with custom collection names.

---

# **10. High-Value Gotchas in the Core Surface**

| Gotcha                                                                    | Why it matters                                                                      |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `static validate(options)` and instance `validate()` are unrelated        | one runs MongoDB collection validation; the other runs ORM schema validation        |
| `defaults` exists but is not used by `create()` or `save()`               | do not expect subclass `defaults` to auto-apply                                     |
| the base class does not proxy arbitrary fields as instance properties     | use `get()`, `set()`, `fill()`, or `_doc` access                                    |
| direct `_doc` mutation can desynchronize `_id`                            | mirror sync happens only in constructor, insert success path, and `set("_id", ...)` |
| accessor metadata is cached                                               | dynamic method patching needs `clearCaches()`                                       |
| `collectionName` default is simplistic                                    | custom names should be explicit                                                     |
| `first()` is hydrated query-builder behavior, not raw collection behavior | helpful when reasoning about return types                                           |
| `Model` itself emits no events                                            | evented behavior belongs to `ChangeStream`, not the model class                     |

---

# **11. Summary**

`Model` is architecturally simple but behaviorally broad:

* it keeps very little instance state
* it depends heavily on class-level wiring
* it uses conventions rather than decorators or proxies
* it caches aggressively in a few hot paths
* it splits public convenience APIs from internal underscore machinery
* it preserves an explicit escape hatch to the raw `Collection`

The next chapter should move from structure into behavior: instance CRUD, validation flow, mutation semantics, hydration boundaries, and the exact insert/update/delete lifecycle.

Reply: “Begin Chapter 3” to continue.

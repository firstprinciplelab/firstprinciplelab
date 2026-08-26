---
title: 
description: CHAPTER 7 — Reference Appendix
section: rawmongo-model
docPath: rawmongo/model
category: section: rawmongo-model
sourceFile: src/rawmongo/orm/model.js
tags: [rawmongo, model, orm]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This appendix consolidates the confirmed `model.js` surface into a single quick-reference chapter: file identity, public signatures, defaults, inferred keys, direct error strings, important internals, and confirmed boundaries. It is meant to be used alongside the earlier chapters, not instead of them.

> **Note**
> This appendix reflects the exact source snapshot provided for `model.js`. Where behavior comes from adjacent modules such as `QueryBuilder`, `Validator`, `Collection`, or `MongoClient`, that dependency is called out explicitly.

### **1. Module Snapshot**

| Item                                  | Confirmed value                                                                          |
| ------------------------------------- | ---------------------------------------------------------------------------------------- |
| Source file                           | `src/rawmongo/orm/model.js`                                                              |
| Public export                         | `Model`                                                                                  |
| Export type                           | class                                                                                    |
| Re-exported from package entry        | Yes                                                                                      |
| Imports                               | `#bson` (`ObjectId`), `./builder.js` (`QueryBuilder`), `./validator.js` (`Validator`)    |
| Primary role                          | ORM-style base class and collection-scoped façade                                        |
| Main runtime dependencies             | RawMongo `MongoClient`, `Db`, `Collection`, `QueryBuilder`, `Validator`, BSON `ObjectId` |
| Auto-wired by `MongoClient.connect()` | Yes, in the current codebase                                                             |
| Emits events itself                   | No                                                                                       |
| Returns raw driver-style handles      | Yes, via `native()`, `find(filter)`, `aggregate()`, and `watch()`                        |

#### **1.1 Source block map**

| Source block                           | Approx. lines | Purpose                                                                   |
| -------------------------------------- | ------------- | ------------------------------------------------------------------------- |
| class declaration + static state       | 17–31         | shared client, cache, registry, dynamic morph cache                       |
| constructor + global wiring            | 33–83         | instance initialization, client/cache registration helpers                |
| schema hooks + collection resolution   | 91–178        | subclass hooks, client/db/collection resolution, caches                   |
| query entry points                     | 184–200       | `query()`, `where()`, `select()`, `orderBy()`, `first()`                  |
| validation + instance CRUD             | 208–284       | `_getCollection()`, `validate()`, `create()`, `save()`, `delete()`        |
| accessors / mutators / serialization   | 287–401       | studly-case helpers, `get()`, `set()`, `fill()`, `toJSON()`, `toObject()` |
| relationships                          | 409–497       | all relation helpers and polymorphic resolution                           |
| hydration helpers                      | 504–508       | `_hydrateOne()`, `_hydrateMany()`                                         |
| collection parity helpers              | 519–563       | indexes, distinct, watch, bulk write                                      |
| stats / management / sharding / legacy | 571–655       | diagnostics, commands, sharding, legacy methods                           |
| hydrated lookup helpers                | 663–715       | `findById()`, `findBy()`, `random()`, `chunk()`, etc.                     |
| raw CRUD pass-throughs                 | 723–798       | insert, find, aggregate, update, delete, atomic helpers                   |
| Atlas Search helpers                   | 807–823       | search index creation, listing, update, delete                            |

> **Tip**
> This source map is useful when debugging or reviewing implementation details without rereading the entire file.

---

### **2. Export and Integration Appendix**

#### **2.1 Top-level export table**

| Export  | Type  | Purpose                                                        | Stable?  |
| ------- | ----- | -------------------------------------------------------------- | -------- |
| `Model` | class | base model, query entry point, relation host, collection proxy | ✅ Public |

#### **2.2 Cross-module integration map**

| Module             | How `Model` uses it                                                                                | Why it matters                                                                        |
| ------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `QueryBuilder`     | `query()`, relation builders, static `where/select/orderBy/first`, hydrated `_id` lookup overloads | most fluent read behavior comes from this dependency                                  |
| `Validator`        | instance `validate()`                                                                              | schema validation and default application are delegated here                          |
| BSON `ObjectId`    | static `find(arg, options)` overload detection                                                     | string / `ObjectId` lookup mode is special-cased                                      |
| `MongoClient`      | connected client set via `setClient()`; current codebase auto-calls it from `connect()`            | `Model` cannot resolve collections without a client                                   |
| `Collection`       | almost all static proxy methods delegate here                                                      | most raw CRUD, index, stats, watch, and command behavior is collection-layer behavior |
| package `index.js` | re-exports `Model`                                                                                 | makes `Model` part of the public package surface                                      |

---

### **3. Subclass Hooks and Conventions**

#### **3.1 Built-in hooks**

| Hook / convention             | Kind       | Default                         | Read by `model.js`?                       | Notes                                                     |
| ----------------------------- | ---------- | ------------------------------- | ----------------------------------------- | --------------------------------------------------------- |
| `static get schema()`         | getter     | `null`                          | Yes                                       | drives instance `validate()`                              |
| `static get defaults()`       | getter     | `null`                          | Present, but not used by persistence flow | public-looking, but inert in this file’s save/create path |
| `static get collectionName()` | getter     | `this.name.toLowerCase() + "s"` | Yes                                       | simple pluralization only                                 |
| `static hidden`               | convention | absent → empty                  | Yes                                       | serialization-only                                        |
| `static appends`              | convention | absent → empty                  | Yes                                       | serialization-only                                        |

#### **3.2 Exact collection and key inference formulas**

| Inference target                             | Formula                                        |
| -------------------------------------------- | ---------------------------------------------- |
| default collection name                      | `this.name.toLowerCase() + "s"`                |
| `hasMany()` default foreign key              | `this.constructor.name.toLowerCase() + "_id"`  |
| `hasOne()` default foreign key               | same as `hasMany()`                            |
| `belongsTo()` default foreign key            | `RelatedModel.name.toLowerCase() + "_id"`      |
| `belongsToMany()` default foreign key        | `RelatedModel.name.toLowerCase() + "_ids"`     |
| `belongsToManyInverse()` default foreign key | `this.constructor.name.toLowerCase() + "_ids"` |
| `hasManyThrough()` default first key         | `this.constructor.name.toLowerCase() + "_id"`  |
| `hasManyThrough()` default second key        | `IntermediateModel.name.toLowerCase() + "_id"` |
| `morphMany()` / `morphTo()` id field         | `${name}_id`                                   |
| `morphMany()` / `morphTo()` type field       | `${name}_type`                                 |
| fallback morph collection                    | `type.toLowerCase() + "s"`                     |

> **Warning**
> These formulas use simple lowercase class names. They do not consult `collectionName`, do not insert underscores, and do not handle irregular plurals.

---

### **4. Public Instance API Quick Reference**

#### **4.1 Lifecycle, validation, document access, and serialization**

| Signature                    | Returns         | Local state changes                                      | DB I/O       | Notes                                                             |
| ---------------------------- | --------------- | -------------------------------------------------------- | ------------ | ----------------------------------------------------------------- |
| `constructor(data = {})`     | instance        | sets `_doc`, `_id`; may auto-register subclass once      | No           | stores input object by reference initially                        |
| `validate()`                 | `void`          | may replace `_doc` with `Validator.validate(...)` result | No           | no-op when `schema` is falsy                                      |
| `async save(options = {})`   | `Promise<this>` | may set `_doc._id` and `_id` on insert                   | Yes          | insert when `_doc._id` is falsy; update via `$set` when truthy    |
| `async delete(options = {})` | `Promise<void>` | none                                                     | Yes or no-op | returns early when `_doc._id` is falsy; does not clear local data |
| `get(key)`                   | field value     | none                                                     | No           | accessor-aware                                                    |
| `set(key, value)`            | `this`          | writes `_doc`; syncs `_id` when key is `_id`             | No           | mutator-aware; mutator return value is ignored                    |
| `fill(attributes = {})`      | `this`          | repeated `set()` calls                                   | No           | mass assignment, no field guard                                   |
| `toJSON()`                   | plain object    | none                                                     | No           | shallow clone, applies `appends`, removes `hidden`                |
| `toObject()`                 | plain object    | none                                                     | No           | alias for `toJSON()`                                              |

#### **4.2 Relationship helpers**

| Signature                                                                            | Returns                  | Immediate DB I/O | Notes                                                              |
| ------------------------------------------------------------------------------------ | ------------------------ | ---------------- | ------------------------------------------------------------------ |
| `hasMany(RelatedModel, foreignKey = null, localKey = "_id")`                         | `QueryBuilder`           | No               | related query filtered by local key value                          |
| `hasOne(RelatedModel, foreignKey = null, localKey = "_id")`                          | `QueryBuilder`           | No               | just delegates to `hasMany()`                                      |
| `belongsTo(RelatedModel, foreignKey = null, ownerKey = "_id")`                       | `QueryBuilder`           | No               | missing/falsy foreign key returns builder filtered to `_id = null` |
| `belongsToMany(RelatedModel, foreignKey = null, relatedKey = "_id")`                 | `QueryBuilder`           | No               | translates local id array into `whereIn()`                         |
| `belongsToManyInverse(RelatedModel, foreignKey = null)`                              | `QueryBuilder`           | No               | uses array-membership matching on related collection               |
| `hasManyThrough(RelatedModel, IntermediateModel, firstKey = null, secondKey = null)` | `QueryBuilder`           | No               | aggregation-backed builder                                         |
| `morphMany(RelatedModel, name)`                                                      | `QueryBuilder`           | No               | filters by `${name}_id` and `${name}_type`                         |
| `async morphTo(name)`                                                                | `Promise<Model \| null>` | Yes              | resolves model class, then executes lookup                         |

> **Note**
> All relation helpers except `morphTo()` are query starters. They do not fetch documents until the returned builder is executed.

---

### **5. Public Static API Quick Reference**

#### **5.1 Wiring, registration, and query entry points**

| Signature                                              | Returns                 | State changes                                        | DB I/O | Notes                                                        |
| ------------------------------------------------------ | ----------------------- | ---------------------------------------------------- | ------ | ------------------------------------------------------------ |
| `static setClient(client)`                             | `void`                  | sets class client; bumps global client epoch         | No     | invalidates cached collection handles                        |
| `static setCache(cache)`                               | `void`                  | sets class cache engine                              | No     | only forwarded into `QueryBuilder`                           |
| `static register(modelClass, name = modelClass?.name)` | `modelClass`            | marks class as registered; writes to shared registry | No     | returns input; throws only when name is required but missing |
| `static registerAs(name, modelClass)`                  | `modelClass`            | marks class as registered; writes to shared registry | No     | explicit alias registration                                  |
| `static resolve(name)`                                 | `ModelClass \| null`    | none                                                 | No     | registry lookup only                                         |
| `static get schema()`                                  | `null` by default       | none                                                 | No     | subclass override point                                      |
| `static get defaults()`                                | `null` by default       | none                                                 | No     | not consumed by save/create path                             |
| `static get collectionName()`                          | string                  | none                                                 | No     | subclass override point                                      |
| `static native()`                                      | raw `Collection`        | may fill collection cache                            | No     | escape hatch to resolved collection                          |
| `static clearCaches(options = {})`                     | `void`                  | clears per-class caches; optional global clears      | No     | `options.global === true` also clears shared registry maps   |
| `static query()`                                       | `QueryBuilder`          | none                                                 | No     | builder is created immediately; DB work happens later        |
| `static where(...args)`                                | `QueryBuilder`          | none                                                 | No     | `query().where(...)`                                         |
| `static select(...args)`                               | `QueryBuilder`          | none                                                 | No     | `query().select(...)`                                        |
| `static orderBy(...args)`                              | `QueryBuilder`          | none                                                 | No     | `query().orderBy(...)`                                       |
| `static first()`                                       | `Promise<this \| null>` | none                                                 | Yes    | shortcut to `query().first()`                                |
| `static async create(attributes = {}, options = {})`   | `Promise<this>`         | allocates instance; save may mutate `_id`            | Yes    | constructor + instance `save()`                              |

#### **5.2 Hydrated lookup helpers**

| Signature                                             | Returns                 | Hydrates models?                  | Notes                               |
| ----------------------------------------------------- | ----------------------- | --------------------------------- | ----------------------------------- |
| `static async findById(id, options = {})`             | `Promise<this \| null>` | Yes                               | collection lookup + `_hydrateOne()` |
| `static async findBy(field, value, options = {})`     | `Promise<this \| null>` | Yes                               | field lookup                        |
| `static async findAllBy(field, value, options = {})`  | `Promise<this[]>`       | Yes                               | array hydration                     |
| `static async findByEmail(email, options = {})`       | `Promise<this \| null>` | Yes                               | convenience wrapper                 |
| `static async findByUsername(username, options = {})` | `Promise<this \| null>` | Yes                               | convenience wrapper                 |
| `static async random(size = 1)`                       | `Promise<this[]>`       | Yes                               | sample + hydration                  |
| `static async latest(limit = 1)`                      | `Promise<this[]>`       | Yes                               | collection helper + hydration       |
| `static async oldest(limit = 1)`                      | `Promise<this[]>`       | Yes                               | collection helper + hydration       |
| `static async chunk(size, callback)`                  | `Promise<void>`         | callback receives hydrated models | wraps collection `chunk()` callback |

#### **5.3 Lightweight scalar / array helpers**

| Signature                                | Returns            | Hydrates models? | Notes               |
| ---------------------------------------- | ------------------ | ---------------- | ------------------- |
| `static async exists(filter = {})`       | `Promise<boolean>` | No               | boolean-only helper |
| `static async pluck(field, filter = {})` | `Promise<any[]>`   | No               | array of values     |

#### **5.4 Raw handles and raw CRUD**

| Signature                                                      | Returns                                       | Caller-managed lifecycle?     | Notes                                           |
| -------------------------------------------------------------- | --------------------------------------------- | ----------------------------- | ----------------------------------------------- |
| `static async insertOne(doc, options)`                         | normalized insert result                      | No                            | may mutate input `doc._id` via collection layer |
| `static async insertMany(docs, options)`                       | normalized insert result                      | No                            | may mutate each input doc                       |
| `static find(arg, options)`                                    | hydrated model lookup **or** raw `FindCursor` | Yes, when cursor path is used | string / `ObjectId` enters hydrated lookup mode |
| `static async findOne(filter, options)`                        | raw document or `null`                        | No                            | plain document, not model                       |
| `static async estimatedDocumentCount(options)`                 | `Promise<number>`                             | No                            | delegated to collection layer                   |
| `static async countDocuments(filter, options)`                 | `Promise<number>`                             | No                            | delegated to collection layer                   |
| `static aggregate(pipeline, options)`                          | raw `AggregationCursor`                       | Yes                           | no hydration                                    |
| `static async updateOne(filter, update, options)`              | normalized update result                      | No                            | raw collection behavior                         |
| `static async updateMany(filter, update, options)`             | normalized update result                      | No                            | raw collection behavior                         |
| `static async replaceOne(filter, replacement, options)`        | normalized update result                      | No                            | raw collection behavior                         |
| `static async findOneAndUpdate(filter, update, options)`       | raw document or raw metadata envelope         | No                            | collection atomic helper                        |
| `static async findOneAndReplace(filter, replacement, options)` | raw document or raw metadata envelope         | No                            | collection atomic helper                        |
| `static async deleteOne(filter, options)`                      | normalized delete result                      | No                            | raw collection behavior                         |
| `static async deleteMany(filter, options)`                     | normalized delete result                      | No                            | raw collection behavior                         |
| `static async findOneAndDelete(filter, options)`               | raw document or raw metadata envelope         | No                            | collection atomic helper                        |
| `static async findOneAndUpdateModel(filter, update, options)`  | `Promise<this \| null>`                       | No                            | hydrated wrapper around raw atomic helper       |
| `static async findOneAndDeleteModel(filter, options)`          | `Promise<this \| null>`                       | No                            | hydrated wrapper around raw atomic helper       |

#### **5.5 Indexes, streams, diagnostics, commands, sharding, legacy, and search**

##### **Indexes, distinct, watch, and bulk**

| Signature                                         | Returns                | Lifecycle / notes                                      |
| ------------------------------------------------- | ---------------------- | ------------------------------------------------------ |
| `static async createIndex(keySpec, options)`      | raw command reply      | single-index convenience                               |
| `static async createIndexes(indexSpecs, options)` | raw command reply      | index spec objects may be mutated downstream           |
| `static async dropIndex(indexName)`               | raw command reply      | model layer exposes only `indexName`                   |
| `static async dropIndexes(options)`               | raw command reply      | delegated collection behavior                          |
| `static async getIndexes()`                       | `Promise<any[]>`       | alias-style index listing                              |
| `static async listIndexes()`                      | `Promise<any[]>`       | array result, not index cursor                         |
| `static async reIndex()`                          | raw command reply      | delegated collection behavior                          |
| `static async hideIndex(indexName)`               | raw command reply      | delegated collection behavior                          |
| `static async unhideIndex(indexName)`             | raw command reply      | delegated collection behavior                          |
| `static async distinct(key, filter, options)`     | `Promise<any[]>`       | scalar array result                                    |
| `static watch(pipeline, options)`                 | raw `ChangeStream`     | caller should close the stream                         |
| `static async bulkWrite(operations, options)`     | normalized bulk result | client-side convenience loop in current implementation |

##### **Stats, management, and sharding**

| Signature                                            | Returns                    | Notes                                                |
| ---------------------------------------------------- | -------------------------- | ---------------------------------------------------- |
| `static async stats(options)`                        | raw stats reply            | collection stats                                     |
| `static async dataSize()`                            | `Promise<number>`          | derived scalar                                       |
| `static async storageSize()`                         | `Promise<number>`          | derived scalar                                       |
| `static async totalIndexSize()`                      | `Promise<number>`          | derived scalar                                       |
| `static async totalSize()`                           | `Promise<number>`          | derived scalar                                       |
| `static async isCapped()`                            | `Promise<boolean>`         | derived scalar                                       |
| `static async latencyStats(options)`                 | `Promise<any[]>`           | aggregation-backed diagnostic                        |
| `static async validate(options)`                     | raw validate-command reply | collection validate command, not ORM schema validate |
| `static async renameCollection(newName, dropTarget)` | raw command reply          | management helper                                    |
| `static async drop()`                                | raw command reply          | collection drop                                      |
| `static async mapReduce(map, reduce, options)`       | raw command reply          | stringifies function arguments                       |
| `static explain(verbosity)`                          | explain helper object      | delegated collection explain wrapper                 |
| `static async getShardDistribution()`                | shard info or message      | delegated collection behavior                        |
| `static async getShardVersion()`                     | raw command reply          | sharding helper                                      |
| `static async analyzeShardKey(key)`                  | raw command reply          | sharding helper                                      |
| `static async configureQueryAnalyzer(options)`       | raw command reply          | sharding helper                                      |

##### **Legacy and Atlas Search**

| Signature                                          | Returns                                       | Notes                        |
| -------------------------------------------------- | --------------------------------------------- | ---------------------------- |
| `static async count(filter, options)`              | `Promise<number>`                             | legacy count helper          |
| `static async remove(filter, options)`             | normalized delete result                      | legacy delete helper         |
| `static async findAndModify(options)`              | raw command reply                             | legacy atomic command helper |
| `static async createSearchIndex(description)`      | search index name or collection-layer result  | Atlas Search helper          |
| `static async createSearchIndexes(descriptions)`   | search index names or collection-layer result | Atlas Search helper          |
| `static async dropSearchIndex(name)`               | raw command reply                             | Atlas Search helper          |
| `static async updateSearchIndex(name, definition)` | raw command reply                             | Atlas Search helper          |
| `static async listSearchIndexes(options = {})`     | `Promise<any[]>`                              | Atlas Search listing         |

---

### **6. Direct Error Strings and Guard Behaviors**

#### **6.1 Errors thrown directly by `model.js`**

| Trigger                                                                       | Exact error string                                           |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------ |
| resolving a collection with no configured client                              | `Database client not set. Call Model.setClient(client).`     |
| `Model.register(modelClass)` where `modelClass` exists but has no usable name | `Model.register(modelClass): modelClass.name is required`    |
| `Model.registerAs(name, modelClass)` with missing `name`                      | `Model.registerAs(name, modelClass): name is required`       |
| `Model.registerAs(name, modelClass)` with missing `modelClass`                | `Model.registerAs(name, modelClass): modelClass is required` |

#### **6.2 Non-throwing guards and fallback behaviors**

| Situation                                                            | Confirmed behavior                       |
| -------------------------------------------------------------------- | ---------------------------------------- |
| `register(null)`                                                     | returns the input value without throwing |
| `resolve(falsyName)`                                                 | returns `null`                           |
| `delete()` with falsy `_doc._id`                                     | returns early, no DB call                |
| `morphTo(name)` with missing id or type                              | returns `null`                           |
| `belongsTo()` with falsy local foreign key value                     | returns builder filtered to `_id = null` |
| `find(null, options)` or another falsy non-string/non-`ObjectId` arg | raw cursor mode with `{}` filter         |
| `save()` with falsy `_doc._id`                                       | insert branch                            |
| `save()` with truthy `_doc._id`                                      | update branch                            |

> **Note**
> Validation errors raised during instance `validate()` are not thrown by `model.js` itself; they are surfaced from `Validator`.

---

### **7. Important Internal Machinery**

These members are implementation details, but they explain the module’s actual behavior.

| Member                          | Kind                | Why it matters                                            | Stable? |
| ------------------------------- | ------------------- | --------------------------------------------------------- | ------- |
| `_cacheEngine()`                | static internal     | resolves subclass cache or global cache                   | No      |
| `_resolveClient()`              | static internal     | central client guard                                      | No      |
| `_resolveDbName()`              | static internal     | returns class `_dbName`                                   | No      |
| `_collection()`                 | static internal     | hot-path resolved collection cache                        | No      |
| `_getCollection()`              | instance internal   | instance bridge to static collection resolution           | No      |
| `_getCollectionOLD()`           | compatibility shim  | deprecated alias kept for compatibility                   | No      |
| `_studlyCase()`                 | static internal     | derives accessor/mutator method names                     | No      |
| `_attributeMeta(key, instance)` | static internal     | caches getter/setter lookup results                       | No      |
| `_hydrateOne(doc)`              | static internal     | wraps one raw doc in model instance                       | No      |
| `_hydrateMany(docs)`            | static internal     | wraps many raw docs in model instances                    | No      |
| `kCollectionCache`              | symbol              | per-class collection cache slot                           | No      |
| `kAttrMetaCache`                | symbol              | per-class accessor/mutator metadata cache                 | No      |
| `kRegistered`                   | symbol              | per-class “already registered” sentinel                   | No      |
| `_clientEpoch`                  | static shared state | invalidates cached collection handles after `setClient()` | No      |
| `_registry`                     | static shared state | global morph type registry                                | No      |
| `_dynamicMorphModels`           | static shared state | cached fallback morph model classes                       | No      |

> **Warning**
> `clearCaches({ global: true })` clears `_registry` and `_dynamicMorphModels`, but it does not reset the symbol-based registration sentinel already stored on classes.

---

### **8. Confirmed Capability Boundaries**

| Capability                                   | Status in `model.js`                                   | Consequence                                                                                |
| -------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| dirty tracking                               | ❌ Not implemented                                      | instance `save()` sends broad `$set` updates                                               |
| `$unset` generation from missing fields      | ❌ Not implemented                                      | deleting a property locally does not remove it in storage                                  |
| auto timestamps                              | ❌ Not implemented                                      | no built-in `createdAt` / `updatedAt` writes                                               |
| model lifecycle hooks                        | ❌ Not implemented                                      | no `beforeSave`, `afterSave`, etc.                                                         |
| eager loading                                | ❌ Not implemented                                      | relations are query starters only                                                          |
| guarded / fillable protection                | ❌ Not implemented                                      | `fill()` and constructor accept arbitrary enumerable keys                                  |
| deep serialization clone                     | ❌ Not implemented                                      | `toJSON()` is shallow                                                                      |
| deep nested schema validation                | ❌ Not implemented in this file’s validator integration | nested objects are not fully schema-walked here                                            |
| unknown-field stripping                      | ❌ Not implemented                                      | undeclared fields survive validation                                                       |
| uniform `_id` casting on all paths           | ❌ Not implemented                                      | some lookup helpers cast; instance save/delete do not                                      |
| model-emitted events                         | ❌ Not implemented                                      | change observation uses `watch()` instead                                                  |
| full driver-option parity on all write paths | ⚠️ Not guaranteed                                      | collection-layer forwarding is narrower than official driver expectations in several paths |

---

### **9. Return-Type Cheat Sheet**

This matrix is the fastest way to decide whether a call gives you hydrated models, plain data, or a raw handle.

| Need                                    | Use                                                                  | Returns                  |
| --------------------------------------- | -------------------------------------------------------------------- | ------------------------ |
| new validated model persisted           | `Model.create(attrs)`                                                | hydrated model instance  |
| save current instance                   | `instance.save()`                                                    | same instance            |
| one hydrated model by `_id`             | `Model.findById(id)` or `Model.find(idStringOrObjectId)`             | model or `null`          |
| one raw document                        | `Model.findOne(filter)`                                              | plain document or `null` |
| many hydrated models                    | `Model.query().get()` / `Model.findAllBy(...)` / `Model.latest(...)` | model array              |
| raw find cursor                         | `Model.find(filterObject)`                                           | `FindCursor`             |
| raw aggregation cursor                  | `Model.aggregate(pipeline)`                                          | `AggregationCursor`      |
| relation builder                        | `instance.hasMany(...)`, etc.                                        | `QueryBuilder`           |
| immediate polymorphic parent resolution | `await instance.morphTo(name)`                                       | model or `null`          |
| raw collection handle                   | `Model.native()`                                                     | `Collection`             |
| change stream                           | `Model.watch()`                                                      | `ChangeStream`           |
| scalar existence check                  | `Model.exists(filter)`                                               | boolean                  |
| scalar value array                      | `Model.pluck(field, filter)` / `Model.distinct(...)`                 | array                    |

---

### **10. Minimal Decision Appendix**

| Goal                                | Preferred entry point               | Reason                                         |
| ----------------------------------- | ----------------------------------- | ---------------------------------------------- |
| validated document-style write      | instance `save()`                   | only built-in automatic validation path        |
| fluent hydrated query               | `Model.query()`                     | builder knows model class                      |
| one-off raw collection command      | static proxy method                 | shorter than going through `native()`          |
| full lower-level collection surface | `Model.native()`                    | bypasses model-level signature narrowing       |
| relation-scoped read                | relation helper + builder execution | relations return builders                      |
| polymorphic parent lookup           | `morphTo()`                         | only relation helper that executes immediately |
| serialized API output               | `toJSON()` / `toObject()`           | applies `hidden` and `appends`                 |
| reset hot-path state in tests       | `clearCaches()`                     | clears collection/accessor caches              |

---

### **11. Closing Appendix Notes**

The key architectural rule for `model.js` is unchanged from the earlier chapters:

* instance methods manage a wrapped document
* query methods delegate to `QueryBuilder`
* static proxy methods mostly delegate to `Collection`
* hydration is selective, not universal
* conventions are shallow and explicit
* raw escape hatches are always available

This file is easiest to use correctly when you treat it as a thin hybrid layer rather than a full active-record framework.



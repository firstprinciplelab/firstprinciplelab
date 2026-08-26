---
title: Cross-Module Symbol Index
description: CHAPTER 13 — Cross-Module Symbol Index, Glossary, and Final Quick Reference
section: rawmongo-validator
docPath: rawmongo/validator
category: Cross-Module Symbol Index
sourceFile: src/rawmongo/driver/validator.js
tags: [rawmongo, validator, schema, conformance]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

`Validator` is a small module, but it sits inside a package that also exports raw driver APIs, ORM helpers, migration tooling, GridFS storage, sessions, change streams, and container bindings. This chapter is a final lookup appendix: it condenses the source into one place so you can quickly answer “does this path validate documents, hydrate models, or bypass the validator entirely?” The package root exports `Validator` alongside `Model`, `Mongo`, `QueryBuilder`, `Schema`, `Migrator`, and `GridFSBucket`, and the service provider separately binds both the class and a `mongo.validator` helper.  

> **Note**
>
> This chapter does not introduce new behavior. It summarizes the already-proven source contracts from `validator.js`, `model.js`, the raw driver layer, and the adjacent tooling/storage modules.  

### **1. Cross-Module Symbol Index**

The table below maps the symbols most likely to be confused with `Validator`, especially where names overlap or a “model-like” API is actually raw underneath. It is derived from the package entry, ORM modules, raw collection/driver modules, migration helpers, storage helpers, and service provider bindings.          

| Symbol                                       | Layer                 | What it actually does                                    | Validator-aware? | Notes                                         |
| -------------------------------------------- | --------------------- | -------------------------------------------------------- | ---------------- | --------------------------------------------- |
| `Validator`                                  | ORM utility           | Static validation class                                  | ✅                | Exported from package root                    |
| `Validator.validate(doc, schema)`            | ORM utility           | Validates a plain object and applies defaults            | ✅                | Direct public entry point                     |
| `model.validate()`                           | ORM instance          | Reads `this.constructor.schema` and replaces `this._doc` | ✅                | Instance method                               |
| `model.save(options)`                        | ORM instance          | Validates first, then insert/update                      | ✅                | Passes `options` into write stage             |
| `Model.create(attrs, options)`               | ORM class             | `new this(attrs)` then `save(options)`                   | ✅                | Validated create path                         |
| `Model.schema`                               | ORM class hook        | Source of model validation rules                         | ✅                | Defaults to `null`                            |
| `Model.defaults`                             | ORM class hook        | Present on `Model`, but not used by instance validation  | ❌                | Not part of validator flow                    |
| `Model.native()`                             | ORM escape hatch      | Returns raw driver `Collection`                          | ❌                | Explicit bypass                               |
| `Model.insertOne/updateOne/...`              | ORM class raw helpers | Forward to the collection                                | ❌                | No model validation step                      |
| `Model.validate(options)` **static**         | ORM management helper | Forwards to collection `validate` command                | ❌                | Different from `model.validate()`             |
| `QueryBuilder.insert/update/delete/...`      | ORM fluent raw path   | Uses raw collection operations                           | ❌                | Reads may hydrate models; writes stay raw     |
| `Mongo.collection(name)` / `new Mongo(name)` | ORM/raw bridge        | Returns a raw collection handle                          | ❌                | Factory around `client.db().collection()`     |
| `Collection.validate(options)`               | Driver                | Runs MongoDB `validate` command                          | ❌                | Storage/server validation, not ORM validation |
| `Admin.validateCollection(name, options)`    | Driver/admin          | Runs a collection validate command against the parent DB | ❌                | Admin helper, not ORM validation              |
| `Schema.create/table/drop`                   | Tooling               | Collection/index migration helpers                       | ❌                | Not `Model.schema`                            |
| `Migrator.run()`                             | Tooling               | Uses `Mongo.table('migrations')` raw paths               | ❌                | No validator hook                             |
| `GridFSBucket`                               | Storage               | File/chunk metadata and stream operations                | ❌                | Uses raw collections                          |
| `MongoClient.connect()`                      | Driver bootstrap      | Connects pool and auto-wires `Model`/`Mongo`             | Indirect only    | Enables model-backed saves                    |
| `ClientSession.withTransaction(...)`         | Driver/session        | Wraps transactional command execution                    | Indirect only    | Validation still happens before writes        |
| `ChangeStream` / `watch()`                   | Driver/streaming      | Observes persisted DB changes                            | ❌                | Does not observe validation events            |
| `observer`                                   | Internal utility      | Singleton `EventEmitter` for internal driver events      | ❌                | `Validator` does not emit to it               |

### **2. Name-Collision Map**

Several important method names repeat across layers. The source makes them different APIs, not overloads of the same thing.       

#### **2.1 `validate`**

| API                                       | Meaning                                                 |
| ----------------------------------------- | ------------------------------------------------------- |
| `Validator.validate(doc, schema)`         | ORM field/default validation on a plain object          |
| `model.validate()`                        | ORM document validation using `this.constructor.schema` |
| `Model.validate(options)` **static**      | Raw collection `validate` command                       |
| `Collection.validate(options)`            | Raw collection `validate` command                       |
| `Admin.validateCollection(name, options)` | Parent-db helper for a collection validate command      |

#### **2.2 `watch`**

| API                      | Meaning                        |
| ------------------------ | ------------------------------ |
| `Collection.watch(...)`  | Change stream for a collection |
| `Db.watch(...)`          | Change stream for a database   |
| `MongoClient.watch(...)` | Cluster-wide change stream     |

#### **2.3 `collection` / raw access**

| API                      | Meaning                             |
| ------------------------ | ----------------------------------- |
| `Model._collection()`    | Internal cached collection resolver |
| `Model.native()`         | Public raw collection escape hatch  |
| `Mongo.collection(name)` | Raw collection factory              |
| `Db.collection(name)`    | Driver collection constructor       |

> **Warning**
>
> The most important collision is still `model.validate()` versus `Model.validate(options)`. One is the ORM validator path; the other is a raw database validation command.  

### **3. Import and Container Lookup**

At package level, RawMongo re-exports the validator and the surrounding modules from `src/rawmongo/index.js`. In the application container, the service provider binds both class-level symbols and several convenience helpers such as `mongo.admin`, `mongo.schema`, `mongo.migrator`, `mongo.gridfs`, and `mongo.validator`.  

#### **3.1 Package-root import map**

| Import                          | What you get                |
| ------------------------------- | --------------------------- |
| `Validator`                     | The static validation class |
| `Model`                         | ORM model base class        |
| `Mongo`                         | Raw collection factory      |
| `QueryBuilder`                  | Fluent query/write builder  |
| `Schema`                        | Migration/index helper      |
| `Migrator`                      | Migration runner            |
| `GridFSBucket`                  | GridFS storage helper       |
| `MongoClient`                   | Driver entry point          |
| `Collection`                    | Raw driver collection       |
| `Admin`                         | Admin command helper        |
| `ObjectId` and other BSON types | BSON utilities              |

#### **3.2 Service-provider bindings relevant to validator workflows**

| Binding           | What it resolves to           | Notes                                                          |
| ----------------- | ----------------------------- | -------------------------------------------------------------- |
| `Validator`       | `Validator` class             | Safe class/static usage                                        |
| `mongo.validator` | `new Validator(manager.db())` | Instance-shaped helper; class itself is still static in source |
| `mongo`           | `RawMongoManager`             | Bootstrap/manager layer                                        |
| `mongo.admin`     | `Admin` helper                | Server/admin commands                                          |
| `mongo.schema`    | `Schema` helper               | Migration/index tooling                                        |
| `mongo.migrator`  | `Migrator` helper             | Migration runner                                               |
| `mongo.gridfs`    | `GridFSBucket` helper         | File storage helper                                            |

> **Note**
>
> The `mongo.validator` binding does not prove a database-aware validator API. `validator.js` itself defines only static methods and no custom constructor behavior.  

### **4. Quick Decision Matrix**

The following table is the fastest way to choose the right path in production. It combines the direct validator API, model lifecycle, raw collection APIs, migration/storage helpers, and session/change-stream boundaries.        

| Goal                                               | Best path                                                                                        | Why                                          |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| Validate a plain object now                        | `Validator.validate(doc, schema)`                                                                | Smallest explicit surface                    |
| Save a model with defaults and validation          | `model.save()` or `Model.create()`                                                               | Validator runs automatically                 |
| Perform a raw write with optional manual preflight | `Validator.validate(...)` then `Model.native()` / `Mongo.collection(...)`                        | Validation stays explicit                    |
| Run a partial/raw update without model validation  | `Model.updateOne(...)`, `QueryBuilder.update(...)`, or raw collection `updateOne(...)`           | No full-document validation                  |
| Validate database storage structures               | `Collection.validate(...)`, `Model.validate(options)` static, or `Admin.validateCollection(...)` | Server command, not ORM validation           |
| Use validation inside a transaction                | `model.save({ session })` inside `session.withTransaction(...)`                                  | Validation first, session-aware write second |
| Watch persisted changes                            | `watch()` on collection/db/client                                                                | Change streams do not see validation steps   |
| Create indexes/collections in migrations           | `Schema.create/table/drop` or `Migrator.run()`                                                   | Tooling layer, not validator layer           |
| Store/download large files                         | `GridFSBucket`                                                                                   | Storage layer with raw collections           |

### **5. Safe Schema Authoring Cheat Sheet**

The validator is most reliable when schema rules are flat, explicit, and use supported built-in type descriptors. The table below is a quick review tool before shipping a schema into production. It follows directly from `validate()`, `_normalizeRule()`, and `_checkType()`. 

| Authoring form                                                     | Status           | Why                                                         |
| ------------------------------------------------------------------ | ---------------- | ----------------------------------------------------------- |
| `name: String`                                                     | ✅ Good shorthand | Normalizes to `{ type: String }`                            |
| `age: { type: Number, min: 13 }`                                   | ✅ Good           | Numeric rule survives normalization                         |
| `role: { type: String, enum: ['admin', 'user'], default: 'user' }` | ✅ Good           | Explicit type + enum + default                              |
| `active: { type: Boolean, default: false }`                        | ✅ Good           | Falsy default is protected by explicit type                 |
| `tags: { type: Array, default: () => [] }`                         | ✅ Good           | Enforces array-ness and avoids shared array references      |
| `status: { enum: ['draft', 'live'] }`                              | ❌ Unsafe         | Can normalize to `{ type: Object }`                         |
| `age: { min: 0 }`                                                  | ❌ Unsafe         | Can normalize to `{ type: Object }`                         |
| `email: { match: /@/ }`                                            | ❌ Unsafe         | Can normalize to `{ type: Object }`                         |
| `active: { default: false }`                                       | ❌ Unsafe         | Falsy default alone does not prevent fallback               |
| `tags: [String]`                                                   | ❌ Misleading     | Array-literal descriptor is not enforced as array-of-string |
| `profile: { email: String }`                                       | ❌ Not recursive  | Nested-looking rule is normalized, not traversed            |

> **Tip**
>
> The safest production style is still: one top-level field, one explicit rule object, one explicit supported `type`. 

### **6. Glossary**

These terms are used consistently across the validator documentation because the source uses them in meaningfully different layers.       

| Term                            | Meaning in this documentation                                                                         |
| ------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **validator**                   | `Validator` class and its document-rule engine                                                        |
| **model schema**                | `static get schema()` on a `Model` subclass                                                           |
| **migration schema**            | `Schema.create/table/drop` tooling facade for collections/indexes                                     |
| **raw write**                   | A collection/builder/static helper path that does not call `Validator` automatically                  |
| **hydrated model**              | A model instance created from existing documents, especially via query/builder reads                  |
| **collection validate command** | MongoDB `validate` command exposed by `Collection.validate(...)` and static `Model.validate(options)` |
| **admin validate**              | `Admin.validateCollection(...)`, which runs a collection validate command against the parent DB       |
| **session**                     | `ClientSession`, including transaction state and `withTransaction(...)`                               |
| **change stream**               | `ChangeStream`, which observes persisted DB changes                                                   |
| **bucket**                      | `GridFSBucket`, which stores file metadata and chunks in raw collections                              |
| **observer**                    | Internal singleton `EventEmitter` for driver monitoring/logging, separate from `Validator`            |

### **7. Copy/Paste Quick Reference**

The snippets below use only source-proven APIs.

#### **7.1 Direct validation of a plain object**

```js picker
import { Validator } from '#rawmongo';

const schema = {
  name: { type: String, required: true },
  role: { type: String, default: 'user' },
};

const out = Validator.validate({ name: 'Ada' }, schema);
console.log(out.role); // 'user'
```

This is the narrowest validator path: no model, no client, no database bootstrap.  

#### **7.2 Model-backed validated save**

```js picker
import { MongoClient, Model } from '#rawmongo';

class User extends Model {
  static get schema() {
    return {
      name: { type: String, required: true },
      role: { type: String, default: 'user' },
    };
  }
}

const client = new MongoClient('mongodb://127.0.0.1:27017/app');
await client.connect();

const user = await User.create({ name: 'Ada' });
console.log(user.toJSON().role); // 'user'
```

`MongoClient.connect()` auto-wires `Model` and `Mongo`, and `Model.create()` reaches the validator by constructing an instance and calling `save()`.  

#### **7.3 Raw update with explicit manual preflight**

```js picker
import { Validator } from '#rawmongo';

const patch = Validator.validate(
  { role: 'admin' },
  { role: { type: String, enum: ['admin', 'user'] } }
);

await User.native().updateOne({ _id: userId }, { $set: patch });
```

This pattern is useful when you want raw collection control but still want a deliberate validation step first. `User.native()` returns the raw collection and does not add ORM validation on its own.   

#### **7.4 Transactional validated save**

```js picker
import { MongoClient, Model } from '#rawmongo';

class User extends Model {
  static get schema() {
    return {
      name: { type: String, required: true },
      role: { type: String, default: 'user' },
    };
  }
}

const client = new MongoClient('mongodb://127.0.0.1:27017/app');
await client.connect();

const session = client.startSession();

await session.withTransaction(async (s) => {
  const user = new User({ name: 'Ada' });
  await user.save({ session: s });
});

session.endSession();
```

The validator still runs before the write. The session only changes the command-execution stage after validation.    

#### **7.5 Database validate command versus ORM validation**

```js picker
const user = new User({ name: 'Ada' });

user.validate();       // ORM validation via Validator
await User.validate(); // collection validate command
```

The two calls are intentionally different APIs with different meanings.  

#### **7.6 Migration/index tooling example**

```js picker
import { Schema } from '#rawmongo';

await Schema.create('sessions', (collection) => {
  collection.index('expires_at', { expireAfterSeconds: 0 });
});
```

This is migration/index tooling, not `Validator`-driven document validation. The shipped sessions migration uses exactly this style for a TTL index.   

#### **7.7 GridFS storage path**

```js picker
import { GridFSBucket } from '#rawmongo';

const bucket = new GridFSBucket(client.db('app'));
const upload = bucket.openUploadStream('avatar.png', {
  metadata: { ownerId: userId }
});
```

GridFS metadata and chunks are stored through raw collections inside the bucket; they do not pass through `Validator` automatically.  

### **8. Final Reference Takeaway**

The quickest reliable mental model is still this:

```text picker
Validator-aware:
  Validator.validate(...)
  model.validate()
  model.save()
  Model.create(...)

Raw / non-validating by default:
  Model.native()
  static Model insert/update/delete helpers
  QueryBuilder writes
  Mongo.collection(...)
  Collection CRUD
  Collection.validate / Model.validate(options) static / Admin.validateCollection(...)
  Schema / Migrator / GridFSBucket / ChangeStream / observer
```

That model remains faithful to the source and is the safest way to reason about validator behavior inside the wider RawMongo package.  
---
title: Sessions
description: CHAPTER 11 — Sessions, Streams, Tooling, and Other Non-Validator Boundaries
section: rawmongo-validator
docPath: rawmongo/validator
category: Sessions
sourceFile: src/rawmongo/driver/validator.js
# tags: [rawmongo, validator, schema, conformance]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

### **1. Why This Chapter Exists**

`Validator` lives in RawMongo’s ORM layer, but the package exports it beside many other modules that sound related: `Schema`, `Migrator`, `GridFSBucket`, `Mongo`, `Collection`, `Admin`, `ChangeStream`, and session support. The source makes a narrower promise: `Validator` participates in explicit document-validation paths, while many adjacent modules are raw driver, tooling, storage, or administrative surfaces that never call it automatically.   

This chapter clarifies those boundaries so you can answer questions like:

* “Does a transaction change validator behavior?”
* “Does GridFS metadata go through model validation?”
* “Is `Schema` the same thing as a model schema?”
* “Is `Model.validate()` always the ORM validator?”
* “Do change streams or internal observers see validation events?”

The short answer is usually: **validation is explicit and local; most adjacent modules stay raw unless you place `Validator` in the path yourself.**  

---

### **2. Boundary Matrix**

The table below summarizes where `Validator` is and is not involved.

| Surface                                    | Automatic `Validator` use? | What actually happens                                                               |
| ------------------------------------------ | -------------------------- | ----------------------------------------------------------------------------------- |
| `Validator.validate(doc, schema)`          | ✅ Yes                      | Direct synchronous validation/defaulting                                            |
| `model.validate()` instance                | ✅ Yes                      | Reads `this.constructor.schema`, then assigns `this._doc = Validator.validate(...)` |
| `model.save(options)`                      | ✅ Yes                      | Runs instance validation first, then raw insert/update                              |
| `Model.create(attributes, options)`        | ✅ Yes                      | Instantiates, then calls `save(options)`                                            |
| `Model.validate(options)` static           | ❌ No                       | Forwards to collection `validate` command                                           |
| `Collection.validate(options)`             | ❌ No                       | Sends MongoDB `validate` command                                                    |
| `Admin.validateCollection(name, options)`  | ❌ No                       | Sends database validation command against the parent DB                             |
| `Mongo.collection(...)` / `new Mongo(...)` | ❌ No                       | Returns a raw collection handle                                                     |
| `QueryBuilder.insert/update/delete/...`    | ❌ No                       | Uses collection methods directly                                                    |
| `Schema` / `Migrator`                      | ❌ No                       | Migration/index tooling over raw collections                                        |
| `GridFSBucket`                             | ❌ No                       | Chunk/file metadata storage over raw collections                                    |
| `ChangeStream` / `watch()`                 | ❌ No                       | Streams persisted database changes, not validation activity                         |
| `ClientSession` / transactions             | ❌ Not during validation    | Sessions affect the command-execution stage after validation                        |
| `observer`                                 | ❌ No                       | Global internal event emitter exists, but `Validator` does not emit into it         |

This division follows directly from the package exports, the `Validator` implementation, the `Model` instance lifecycle, the static `Model` helpers, the raw `Mongo` factory, the builder write methods, the migration helpers, the GridFS bucket, the change-stream implementation, and the observer utility.          

> **Warning**
>
> RawMongo uses the word **validate** in multiple layers. Only `Validator.validate(...)` and `model.validate()` instance mean ORM document validation. `Collection.validate(...)`, static `Model.validate(options)`, and `Admin.validateCollection(...)` are database/storage validation commands, not schema-rule execution.    

---

### **3. Transactions and Sessions**

#### **3.1 The validator itself is session-agnostic**

`validator.js` contains only synchronous rule logic. It does not accept a session parameter, read transaction state, inspect client state, or touch command execution. It simply validates a document and returns a result or throws an `Error`. 

That means sessions and transactions do **not** alter:

* required-field behavior
* default application
* rule normalization
* type enforcement
* enum/min/max/match checks

Those semantics stay identical whether you are inside or outside a transaction. 

#### **3.2 How sessions still combine with validated saves**

Although `Validator` itself is session-agnostic, `Model.save(options)` forwards its `options` object into the actual collection write methods after validation. On updates it calls `col.updateOne(..., options)`, and on inserts it calls `col.insertOne(doc, options)`. That is the point where sessions matter. 

At the driver layer, `MongoClient.executeCommand(dbName, command, options)` checks `options.session` and injects:

* `lsid`
* `txnNumber`
* `autocommit: false`
* `startTransaction: true` on the first transactional command

when the provided `ClientSession` is in a transaction. `ClientSession.startTransaction()`, `commitTransaction()`, `abortTransaction()`, and `withTransaction(...)` manage that state.  

##### **Validated save inside a transaction**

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
  await user.save({ session: s }); // validate first, then write with session
});

session.endSession();
await client.close();
```

In that flow, the sequence is:

```text picker
user.save({ session })
  -> user.validate()
  -> Validator.validate(this._doc, schema)
  -> collection insert/update with { session }
  -> MongoClient.executeCommand injects lsid/txn metadata
```

That is the supported way to combine ORM validation with transactional writes.    

> **Note**
>
> Raw static write helpers such as `Model.updateOne(...)` or `QueryBuilder.update(...)` can still participate in a session if you pass driver options through the raw path, but those helpers bypass `Validator` entirely. Use `save({ session })` when you want both validation and transaction-aware persistence.  

---

### **4. Change Streams and Watch APIs**

#### **4.1 `Validator` does not emit change events**

`Validator` does not extend `EventEmitter`, import the internal observer, or emit any events of its own. Validation success and failure are visible through returned values and thrown errors only. 

By contrast, RawMongo’s change-stream surface is explicitly evented and iterable:

* `Collection.watch(...)`
* `Db.watch(...)`
* `MongoClient.watch(...)`

all return a `ChangeStream` instance. `ChangeStream` extends `EventEmitter`, supports `stream.on('change', fn)`, and also supports `next()`, `hasNext()`, and async iteration via `[Symbol.asyncIterator]`.    

#### **4.2 What a change stream can and cannot tell you about validation**

A change stream sees **persisted database changes**, not pre-write validation steps. That means:

* a failed validation never becomes a change-stream event
* a successful validated save may later appear in a change stream, because it eventually becomes an insert or update command
* raw writes and validated writes are indistinguishable at the stream level unless your application adds its own metadata

This follows from the separation between `Validator` and the persistence/streaming layers.   

##### **Two supported change-stream consumption modes**

```js picker
// Evented
const stream = User.native().watch();
stream.on('change', (change) => {
  console.log(change);
});

// Async iteration
for await (const change of User.native().watch()) {
  console.log(change);
}
```

Those modes come from `ChangeStream` itself, not from `Validator`.   

---

### **5. Tooling Boundary: `Schema` and `Migrator`**

#### **5.1 RawMongo `Schema` is migration/index tooling, not ORM field validation**

RawMongo exports a `Schema` class from the migration/tooling layer. Its `create(...)` and `table(...)` methods construct a `Blueprint`, collect index definitions, and then call `blueprint.build()`. `build()` resolves a raw collection with `Mongo.collection(this.collectionName)` and creates indexes with `createIndex(...)`. `Schema.drop(...)` drops the collection through the raw `Mongo` factory.   

That means this `Schema` API is about:

* collections
* indexes
* migration-time definitions
* operational DDL-like tasks

It is **not** the same concept as `Model.schema` or the `schema` object passed into `Validator.validate(...)`.   

##### **Source-proven distinction**

| Name                       | Layer   | Purpose                               |
| -------------------------- | ------- | ------------------------------------- |
| `Model.schema`             | ORM     | Per-document validation/default rules |
| `Schema.create/table/drop` | Tooling | Collection/index migration helpers    |

> **Warning**
>
> Do not confuse “model schema” with the migration `Schema` facade. They solve different problems and do not call each other automatically.   

#### **5.2 `Migrator` uses raw `Mongo.table(...)` paths**

`Migrator.run()`:

1. ensures the repository state exists
2. reads already-ran migration filenames with `Mongo.table('migrations').pluck('migration')`
3. scans migration files from `./database/migrations`
4. dynamically imports each pending migration class
5. runs `instance.up()`
6. records the migration by calling `Mongo.table('migrations').insert({...})`

Those reads and writes go through `Mongo.table(...)`, which returns a `QueryBuilder`, and `QueryBuilder.insert(...)` calls raw collection `insertOne`/`insertMany` methods directly. There is no `Validator` call in that path.   

##### **Practical consequence**

If you want validation for documents created during migrations, you must choose it explicitly. The built-in migration tooling is operational/raw, not model-validation-aware.  

---

### **6. Storage Boundary: `GridFSBucket`**

#### **6.1 GridFS uses raw collections, not the ORM validator**

`GridFSBucket` is a storage/streaming module. Its constructor receives a `Db` and creates two raw collections:

* `${bucketName}.files`
* `${bucketName}.chunks`

with defaults `bucketName = 'fs'` and `chunkSize = 255 * 1024`. Upload and download operations work directly through those collections. `Validator` is not involved. 

#### **6.2 Upload path**

`openUploadStream(...)` delegates to `openUploadStreamWithId(...)`, which returns a `Writable`. During upload it:

* accumulates incoming data into an internal buffer
* writes chunk documents shaped like `{ files_id, n, data: new Binary(data) }`
* on finalization inserts a file metadata document shaped like `{ _id, length, chunkSize, uploadDate, filename, metadata }`

using raw collection `insertOne(...)`. No `Model`, no `Model.schema`, and no `Validator` call appears anywhere in this flow. 

##### **GridFS metadata/chunk documents**

| Collection                     | Document shape proven by source                              |
| ------------------------------ | ------------------------------------------------------------ |
| `fs.chunks` (or custom bucket) | `{ files_id, n, data }`                                      |
| `fs.files` (or custom bucket)  | `{ _id, length, chunkSize, uploadDate, filename, metadata }` |

#### **6.3 Download and file-management path**

`openDownloadStream(id)` and `openDownloadStreamByName(filename, options)` return `Readable` streams. `delete(id)` removes file metadata then chunks; `rename(id, newName)` updates the filename; `find(filter, options)` exposes raw metadata lookup; `drop()` drops both bucket collections. All of these are raw storage operations. 

> **Note**
>
> If you need validation around GridFS metadata, add it yourself before calling the bucket API. This module does not route through `Validator`, and that is consistent with its storage-layer role.  

---

### **7. Administrative Validation Commands vs ORM Validation**

#### **7.1 Three different “validate” concepts coexist**

RawMongo contains all of the following:

| API                                       | Meaning                                   |
| ----------------------------------------- | ----------------------------------------- |
| `Validator.validate(doc, schema)`         | ORM field/default validation              |
| `model.validate()` instance               | ORM document validation using `Validator` |
| `Model.validate(options)` static          | Collection `validate` command             |
| `Collection.validate(options)`            | Collection `validate` command             |
| `Admin.validateCollection(name, options)` | Database command to validate a collection |

These are different on purpose and live in different layers.    

#### **7.2 What the server-side validation commands actually do**

`Collection.validate(options)` builds `{ validate: this.collectionName, ...options }` and executes it against the collection’s database. Static `Model.validate(options)` simply forwards to `this._collection().validate(options)`. `Admin.validateCollection(collectionName, options)` also sends a `validate` command, but against the parent database name of the `Admin` instance’s originating `Db`.   

##### **Example: same word, different behavior**

```js picker
const user = new User({ name: 'Ada' });

user.validate();          // ORM validator; may apply defaults or throw
await User.validate();    // collection/server validate command
```

That difference is visible directly in the source, and mixing the two up is one of the easiest ways to misunderstand this module family.   

---

### **8. Internal Observer and Event Surfaces**

#### **8.1 There is a global internal observer, but `Validator` does not use it**

RawMongo exports `observer` from `utils/observer.js` as a singleton `EventEmitter` for internal driver events, monitoring, and logging. That observer exists in the package, but `validator.js` neither imports it nor emits into it.  

#### **8.2 Other modules do emit or inherit event behavior**

* `MongoClient` extends `EventEmitter`
* `ChangeStream` extends `EventEmitter`
* `MongoClient.connect()` forwards pool `"error"` and `"close"` events to the client emitter

This makes eventing a real part of the driver/streaming layers, but not of the validator.  

#### **8.3 What to do if you want validation observability**

Because there is no built-in validator event hook in this module, the safe pattern is external instrumentation:

```js picker
try {
  const out = Validator.validate(doc, schema);
  console.log('validated', out);
} catch (err) {
  console.error('validation failed', err.message);
}
```

or, in the model path:

```js picker
try {
  await user.save();
} catch (err) {
  console.error(err.message);
}
```

That matches the source: return values and thrown errors are the validator’s only observable outputs.  

---

### **9. Operational Decision Table**

Use this table when deciding whether `Validator` is the right layer for a task.

| Goal                                      | Best path                                                                                       | Why                                          |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Validate and default a plain object       | `Validator.validate(doc, schema)`                                                               | Smallest explicit validation surface         |
| Validate a model before persistence       | `model.save()` or `model.validate()` instance                                                   | ORM-aware path                               |
| Validate inside a transaction             | `model.save({ session })`                                                                       | Validation first, transactional write second |
| Run database storage validation           | `Collection.validate(...)` / `Model.validate(options)` static / `Admin.validateCollection(...)` | Server/database command path                 |
| Manage indexes/collections in migrations  | `Schema` / `Migrator`                                                                           | Tooling layer                                |
| Store or stream large files               | `GridFSBucket`                                                                                  | Storage/streaming layer                      |
| Watch persisted changes                   | `watch()` / `ChangeStream`                                                                      | Streaming layer                              |
| Log internal driver events                | `observer`, `MongoClient`, `ChangeStream` event surfaces                                        | Evented infrastructure                       |
| Perform raw writes without ORM validation | `Mongo.collection(...)`, `Model.native()`, `QueryBuilder`, collection methods                   | Driver/raw path                              |

Each recommendation follows from the explicit separation of the ORM validator, model save lifecycle, raw collection APIs, migration helpers, GridFS storage surface, session injection path, and change-stream/event implementations.           

---

### **10. Chapter Summary**

`Validator` is deliberately narrow.

It validates documents and applies defaults on the ORM/document path. It does **not** become a universal policy layer for transactions, migrations, GridFS, change streams, admin commands, or internal driver events. Sessions and transactions affect the command-execution phase after validation; migration tooling and GridFS are raw operational layers; change streams observe persisted data changes rather than validation; and server-side `validate` commands are completely different from ORM rule validation.         

That boundary is a strength. It keeps the validator predictable, synchronous, and easy to reason about, while letting the rest of RawMongo stay raw where raw behavior is the right abstraction. 

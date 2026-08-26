---
title: Modules
description: CHAPTER 13 — Adjacent RawMongo Modules, Escalation Paths & Integration Patterns
section: rawmongo-gridfs
docPath: 1.x/rawmongo/gridfs/modules
category: Modules
chapter: 1
sourceFile: src/rawmongo/gridfs/bucket.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---



This chapter explains how `GridFSBucket` fits into the rest of the RawMongo codebase. The bucket class is intentionally narrow: it solves file storage and streaming, but it does not try to replace the driver, the provider, or the ORM. In practice, production code usually combines `GridFSBucket` with adjacent modules such as `MongoClient`, `Db`, `Collection`, `FindCursor`, `ChangeStream`, and `MongoServiceProvider`.

The key idea is simple:

> **Use `GridFSBucket` for file workflows. Drop to adjacent modules only when the bucket intentionally does not expose the capability you need.**

---

### **1. Where `GridFSBucket` Sits in the RawMongo Stack**

#### **1.1 Layer placement**

```text picker
MongoClient
   ↓
Db
   ↓
GridFSBucket
   ↓
Collection(".files") + Collection(".chunks")
   ↓
FindCursor / ChangeStream / CRUD commands
```

`GridFSBucket` is not a connection object and not a schema/ORM abstraction. It is a storage helper built on top of `Db.collection(...)` and regular `Collection` methods.

#### **1.2 Responsibilities by layer**

| Layer                  | Main job                                                               | What `GridFSBucket` adds on top                               |
| ---------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------- |
| `MongoClient`          | connection lifecycle, pooling, command execution                       | nothing; bucket depends on it indirectly                      |
| `Db`                   | database scoping and collection access                                 | bucket chooses two collection names within one `Db`           |
| `Collection`           | CRUD, indexes, watch, aggregation, raw collection commands             | bucket uses collection methods to persist chunks and metadata |
| `FindCursor`           | lazy metadata query execution                                          | bucket returns it directly from `find(...)`                   |
| `GridFSBucket`         | chunking, metadata layout, file streaming, filename revision selection | the file-specific behavior                                    |
| `MongoServiceProvider` | dependency injection and default resource wiring                       | can vend a default bucket instance                            |

---

### **2. Module-by-Module Integration Map**

#### **2.1 Top-level integration table**

| Adjacent module                            | How it relates to `GridFSBucket`                                         | Typical reason to use both                                        |
| ------------------------------------------ | ------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| `MongoClient`                              | Provides the client used by the `Db` passed to the bucket                | connect, close, choose DB                                         |
| `Db`                                       | Direct constructor dependency of `GridFSBucket`                          | choose database, collection namespace, rename collections         |
| `Collection`                               | Underlies `filesCollection` and `chunksCollection`                       | create indexes, raw maintenance, watch collections                |
| `FindCursor`                               | Returned directly by `bucket.find(...)`                                  | metadata browsing, pagination, projections                        |
| `ChangeStream`                             | Available through `Collection.watch(...)`, not bucket methods            | observe changes to `*.files` or `*.chunks`                        |
| `MongoServiceProvider` / `RawMongoManager` | Can construct a default bucket for the configured database               | dependency injection, app bootstrap                               |
| `Admin`                                    | Not used by bucket directly                                              | broader database admin work when bucket operations are not enough |
| `Schema` / `Migrator`                      | Not bucket-aware, but can manage related collection lifecycle indirectly | operational setup or maintenance                                  |
| `Model` / `Mongo` / `QueryBuilder`         | No direct GridFS integration in the supplied source                      | use ORM for documents, bucket for files                           |

#### **2.2 What the bucket integrates with directly**

The bucket constructor and methods directly depend on:

* `Db.collection(...)`
* `Collection.insertOne(...)`
* `Collection.findOne(...)`
* `Collection.find(...)`
* `Collection.updateOne(...)`
* `Collection.deleteOne(...)`
* `Collection.deleteMany(...)`
* `Collection.drop()`

Those are the real integration points that define the class.

---

### **3. Integration with `MongoClient`**

#### **3.1 What `MongoClient` provides to bucket users**

`GridFSBucket` never talks to the wire protocol directly. It relies on the `Db` instance, which relies on `MongoClient`, which ultimately executes the commands.

That means `MongoClient` is responsible for:

* connection establishment
* connection pool creation
* command dispatch
* close/shutdown behavior
* session creation at the client layer

#### **3.2 What `GridFSBucket` does *not* inherit from `MongoClient`**

Even though the client auto-wires `Model` and `Mongo`, it does **not** auto-wire `GridFSBucket`.

So these are separate concerns:

| Concern                    | Auto-wired by `MongoClient.connect()`? |
| -------------------------- | -------------------------------------- |
| `Model` client linkage     | Yes                                    |
| `Mongo` client linkage     | Yes                                    |
| default bucket creation    | No                                     |
| bucket registry            | No                                     |
| named bucket configuration | No                                     |

#### **3.3 Practical pattern**

```js picker
import { MongoClient, GridFSBucket } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const db = client.db();

const uploads = new GridFSBucket(db, { bucketName: "uploads" });
const avatars = new GridFSBucket(db, { bucketName: "avatars" });
```

#### **3.4 When to stay at the client layer instead of the bucket layer**

Drop back to `MongoClient` when the real problem is:

* connection lifecycle
* pool sizing
* reconnect/bootstrap sequencing
* session creation
* application-wide shutdown

> **Note**
> `GridFSBucket` is a consumer of a connected client context. It is not a substitute for client lifecycle management.

---

### **4. Integration with `Db`**

`Db` is the most important adjacent module for `GridFSBucket`.

#### **4.1 Why `Db` matters so much**

The bucket constructor takes a `Db`, not a URL, not a client, and not a collection. That single choice determines:

* which database the bucket lives in
* how collection handles are created
* how administrative collection operations can be performed around the bucket

#### **4.2 What `Db` gives you beyond the bucket**

| `Db` capability                           | Why it matters for bucket users                                 |
| ----------------------------------------- | --------------------------------------------------------------- |
| `collection(name)`                        | raw access to `bucket.files` and `bucket.chunks`                |
| `collections()`                           | verify whether bucket collections exist                         |
| `renameCollection(from, to)`              | pair-rename bucket collections during advanced operational work |
| `createCollection(name)`                  | explicit collection bootstrapping if desired                    |
| `dropCollection(name)`                    | low-level collection removal                                    |
| `createIndex(...)` / `createIndexes(...)` | database-scoped index setup for bucket collections              |

#### **4.3 Safe example: bucket plus explicit DB-level verification**

```js picker
import { MongoClient, GridFSBucket } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const db = client.db();

const bucket = new GridFSBucket(db, { bucketName: "uploads" });

const names = (await db.collections()).map((c) => c.collectionName);

console.log({
  filesCollection: `${bucket.bucketName}.files`,
  chunksCollection: `${bucket.bucketName}.chunks`,
  present: names.includes("uploads.files") && names.includes("uploads.chunks")
});

await client.close();
```

#### **4.4 When to escalate from bucket to `Db`**

Use `Db` directly when you need:

* collection enumeration
* pair rename of bucket collections
* DB-scoped index commands
* DB-wide stats or other database-level administration

> **Tip**
> `Db` is the right escalation layer when the task is about **the bucket as a pair of collections**, not about **one file inside the bucket**.

---

### **5. Integration with `Collection`**

The bucket’s most concrete integration is with `Collection`.

#### **5.1 What the bucket already does with collections**

Internally, the bucket stores:

* `this.filesCollection`
* `this.chunksCollection`

Those are plain `Collection` instances.

#### **5.2 Why that is useful to advanced callers**

The bucket does not expose helpers for:

* creating indexes
* watching collection changes
* running aggregation pipelines on bucket data
* distinct queries on metadata
* count helpers beyond `find(...)`

But `Collection` already exposes those capabilities.

#### **5.3 Appropriate direct `Collection` use cases**

| Use case                            | Use bucket only? | Use raw collection too? |
| ----------------------------------- | ---------------- | ----------------------- |
| upload / download / rename / delete | Yes              | Usually no              |
| create bucket indexes               | No               | Yes                     |
| metadata aggregation or counts      | Sometimes        | Often yes               |
| integrity repair                    | No               | Yes                     |
| change streams                      | No               | Yes                     |
| chunk-level inspection              | No               | Yes                     |

#### **5.4 Example: create indexes for a bucket**

```js picker
import { MongoClient, GridFSBucket } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/app").connect();
const db = client.db();

const bucket = new GridFSBucket(db, { bucketName: "uploads" });

await bucket.chunksCollection.createIndex({ files_id: 1, n: 1 });
await bucket.filesCollection.createIndex({ filename: 1, uploadDate: -1 });

await client.close();
```

#### **5.5 Example: count recent files through the metadata collection**

```js picker
const total = await bucket.filesCollection.countDocuments({
  uploadDate: { $gte: new Date("2026-01-01T00:00:00.000Z") }
});

console.log(total);
```

#### **5.6 Example: aggregate metadata directly**

```js picker
const cursor = bucket.filesCollection.aggregate([
  { $match: { "metadata.kind": "avatar" } },
  { $group: { _id: "$metadata.userId", count: { $sum: 1 } } }
]);

const rows = await cursor.toArray();
console.log(rows);
```

> **Warning**
> Raw `Collection` access is powerful, but it bypasses the bucket’s file-oriented semantics. Use it when you really need collection-level control.

---

### **6. Integration with `FindCursor`**

`GridFSBucket.find(...)` is the cleanest built-in escape hatch in the module.

#### **6.1 Why this integration is special**

Unlike upload, download, rename, or delete, `find(...)` does not wrap the result into a bucket-specific abstraction. It returns the raw `FindCursor`.

That means all of the following come from the cursor layer, not from bucket code:

* `sort(...)`
* `skip(...)`
* `limit(...)`
* `project(...)`
* `batchSize(...)`
* async iteration
* `toArray()`
* `count()`
* `close()`

#### **6.2 Best use of `find(...)`**

Use `bucket.find(...)` when you want:

* metadata listings
* revision browsing
* projections
* pagination
* query composition without dropping all the way to `filesCollection`

#### **6.3 Example: metadata query through the bucket escape hatch**

```js picker
const recent = await bucket
  .find({ "metadata.ownerId": "u1" })
  .sort({ uploadDate: -1, _id: 1 })
  .project({
    filename: 1,
    uploadDate: 1,
    length: 1,
    metadata: 1
  })
  .limit(20)
  .toArray();

console.log(recent);
```

#### **6.4 When to skip `find(...)` and use `filesCollection` directly**

Use `filesCollection` instead of `bucket.find(...)` when you need:

* `aggregate(...)`
* `countDocuments(...)`
* `distinct(...)`
* `watch(...)`
* any collection helper the bucket does not surface

> **Tip**
> `bucket.find(...)` is ideal for file metadata browsing. `filesCollection` is better for broader collection operations.

---

### **7. Integration with `ChangeStream`**

`GridFSBucket` itself does not expose a `watch(...)` method, but `Collection` does.

#### **7.1 What this means in practice**

If you want to observe bucket activity, you watch the underlying collections:

* `bucket.filesCollection.watch(...)`
* `bucket.chunksCollection.watch(...)`

#### **7.2 What you can infer from each watched collection**

| Collection watched | What changes tell you                             |
| ------------------ | ------------------------------------------------- |
| `*.files`          | file metadata creation, rename, delete            |
| `*.chunks`         | chunk inserts and chunk deletion activity         |
| both               | full visibility into bucket write/delete behavior |

#### **7.3 Example: watch file metadata changes**

```js picker
const stream = bucket.filesCollection.watch();

stream.on("change", (change) => {
  console.log(change);
});
```

#### **7.4 Why the bucket does not wrap this**

That is consistent with the class design:

* file streaming is bucket-specific
* collection watching is collection-specific

So the code leaves change streams at the collection layer.

> **Warning**
> A watch on `*.files` alone does not tell you everything about physical chunk activity. For full operational visibility, watch `*.chunks` too.

---

### **8. Integration with `MongoServiceProvider` and `RawMongoManager`**

The provider adds a framework-style access path to the bucket.

#### **8.1 What the provider gives you**

`RawMongoManager` exposes:

* `gridfs()` for the configured default database
* `gridfs(dbName)` for an alternate database

It also registers:

* `'mongo.gridfs'` as the default bucket accessor
* `'GridFSBucket'` as the class binding

#### **8.2 Important limitation of the provider helper**

The manager’s `gridfs(dbName)` helper constructs:

```js picker
new GridFSBucket(this.db(...))
```

It does **not** forward custom bucket options such as:

* `bucketName`
* `chunkSize`

So provider-managed `gridfs()` means “default `fs` bucket” unless you manually construct your own instance.

#### **8.3 Example: provider default vs manual custom bucket**

```js picker
const manager = app.resolve("mongo");
await manager.connect();

// Default provider-managed bucket: fs bucket on configured DB
const defaultBucket = manager.gridfs();

// Custom named bucket: manual construction still required
const GridFSBucket = app.resolve("GridFSBucket");
const uploads = new GridFSBucket(manager.db(), {
  bucketName: "uploads",
  chunkSize: 1024 * 1024
});
```

#### **8.4 When provider-managed access is a good fit**

| Scenario                                     | Use `manager.gridfs()`?              |
| -------------------------------------------- | ------------------------------------ |
| App wants the default `fs` bucket            | Yes                                  |
| App needs one quick default bucket singleton | Yes                                  |
| App needs named buckets                      | No, construct them manually          |
| App needs custom chunk sizes                 | No, construct them manually          |
| App needs multiple bucket singletons in DI   | Register your own container bindings |

> **Tip**
> Treat `manager.gridfs()` as a convenience, not as the complete bucket factory for every application shape.

---

### **9. Modules That Do *Not* Directly Integrate with `GridFSBucket`**

This matters because it defines the natural module boundaries.

#### **9.1 `Model`, `Mongo`, and `QueryBuilder`**

There is no source-backed integration where:

* a `Model` stores files through `GridFSBucket`
* `Mongo` returns a bucket
* `QueryBuilder` wraps GridFS metadata automatically

These remain document/ORM-oriented tools, while the bucket remains a file-storage tool.

#### **9.2 `Validator`**

There is no bucket-side validation integration. If you want filename or metadata validation, that belongs in your application wrapper or a separate validation layer.

#### **9.3 `Schema` and `Migrator`**

The supplied source does not show a bucket-aware migration DSL. These modules can still help with operational tasks around the database, but the bucket itself is not directly wrapped by them.

#### **9.4 Why these non-integrations are useful to know**

They tell you what *not* to assume:

| Assumption                                       | True?                      |
| ------------------------------------------------ | -------------------------- |
| “GridFSBucket is part of the ORM.”               | No                         |
| “Model auto-manages bucket files.”               | No                         |
| “Schema/Migrator knows bucket semantics.”        | Not in the supplied source |
| “Validator runs automatically on bucket upload.” | No                         |

> **Note**
> This separation keeps the bucket explicit. Your application decides how file storage relates to your models and validation rules.

---

### **10. Escalation Path Matrix**

This is the practical “where should I go next?” table.

#### **10.1 Start at the highest useful layer**

| Need                                        | Best starting layer                        | Why                                            |
| ------------------------------------------- | ------------------------------------------ | ---------------------------------------------- |
| upload/download a file                      | `GridFSBucket`                             | purpose-built API                              |
| rename or delete one stored file            | `GridFSBucket`                             | file lifecycle helpers already exist           |
| list or paginate file metadata              | `bucket.find(...)`                         | raw cursor already exposed                     |
| aggregate metadata or count documents       | `filesCollection`                          | bucket does not expose aggregate/count helpers |
| add indexes                                 | `Collection` or `Db`                       | bucket has no index API                        |
| pair rename the bucket collections          | `Db`                                       | database-level collection rename helper        |
| wire a default bucket into an app container | `MongoServiceProvider` / `RawMongoManager` | built-in DI support exists                     |
| manage connections and shutdown             | `MongoClient`                              | bucket is not a client manager                 |

#### **10.2 Anti-pattern version of the same table**

| Anti-pattern                                                        | Better choice                                   |
| ------------------------------------------------------------------- | ----------------------------------------------- |
| forcing metadata counts through manual `find(...).toArray().length` | use `filesCollection.countDocuments(...)`       |
| using raw collections for routine upload/download                   | use bucket methods                              |
| expecting provider `gridfs()` to create named buckets               | manually construct with `new GridFSBucket(...)` |
| expecting ORM methods to manage bucket files                        | keep file storage explicit                      |

---

### **11. Cross-Module Recipes**

#### **11.1 Recipe — Default DI bucket plus custom named bucket**

```js picker
const manager = app.resolve("mongo");
const GridFSBucket = app.resolve("GridFSBucket");

await manager.connect();

const defaultFs = manager.gridfs();
const avatars = new GridFSBucket(manager.db(), {
  bucketName: "avatars",
  chunkSize: 128 * 1024
});
```

Use this when:

* the framework default `fs` bucket is convenient
* one or two application-specific named buckets also exist

#### **11.2 Recipe — Bucket plus raw collection watch**

```js picker
const changes = bucket.filesCollection.watch();

changes.on("change", (change) => {
  console.log("file metadata changed:", change);
});
```

Use this when:

* you need reactive file metadata monitoring
* the bucket API itself is intentionally too narrow

#### **11.3 Recipe — Bucket upload plus DB-level pair rename later**

```js picker
const bucket = new GridFSBucket(db, { bucketName: "uploads" });

// ... time passes, files are stored ...

await db.renameCollection("uploads.files", "archive.files");
await db.renameCollection("uploads.chunks", "archive.chunks");

const archive = new GridFSBucket(db, { bucketName: "archive" });
```

Use this only for controlled operational work, not normal application flow.

#### **11.4 Recipe — Metadata browsing through the bucket, aggregation through the collection**

```js picker
const latest = await bucket
  .find({})
  .sort({ uploadDate: -1 })
  .limit(10)
  .toArray();

const byType = await bucket.filesCollection.aggregate([
  { $group: { _id: "$metadata.kind", count: { $sum: 1 } } }
]).toArray();

console.log({ latest, byType });
```

This is the normal mixed-mode pattern:

* bucket for file semantics
* collection for broader analytics

---

### **12. Public API vs Important Internal/Visible Machinery**

#### **12.1 Public integration surface**

| Surface                                   | Public? | Notes                      |
| ----------------------------------------- | ------- | -------------------------- |
| `new GridFSBucket(db, options)`           | Yes     | primary construction path  |
| `bucket.find(...)` returning `FindCursor` | Yes     | intentional escape hatch   |
| provider binding `'mongo.gridfs'`         | Yes     | convenience default bucket |
| provider binding `'GridFSBucket'`         | Yes     | class binding              |

#### **12.2 Important visible machinery**

| Visible object               | Why it matters                         |
| ---------------------------- | -------------------------------------- |
| `bucket.filesCollection`     | raw metadata operations                |
| `bucket.chunksCollection`    | raw chunk operations                   |
| `manager.gridfs()`           | provider-managed default bucket access |
| `db.renameCollection(...)`   | bucket-level pair rename operations    |
| `filesCollection.watch(...)` | observability extension point          |

#### **12.3 Not part of the stable bucket API contract**

| Detail                                                                                | Why to treat carefully                                                 |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| relying on `filesCollection` / `chunksCollection` as long-term compatibility promises | they are visible and useful, but still lower-level than the bucket API |
| assuming ORM integration will appear automatically                                    | not shown in the supplied code                                         |
| assuming provider `gridfs()` will someday infer named buckets                         | not supported by the current source                                    |
| depending on internal stream closure details to extend the class                      | no formal hook system exists                                           |

---

### **13. Summary**

`GridFSBucket` is intentionally placed in the middle of the RawMongo stack:

* above `Db` and `Collection`
* beside, not inside, the ORM layer
* optionally exposed through the service provider
* explicitly constructed for any non-default bucket shape

That makes the surrounding module boundaries very clear:

* use `MongoClient` for lifecycle
* use `Db` for database scope and collection-level administration
* use `GridFSBucket` for file workflows
* use `FindCursor` for metadata querying
* use `Collection` for indexes, watch, aggregation, and repair
* use `MongoServiceProvider` only when its default-bucket convenience matches your needs

This chapter completes the adjacent-module integration picture for `GridFSBucket` without inventing behaviors that the source does not provide.
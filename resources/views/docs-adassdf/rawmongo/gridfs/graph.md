---
title: Internal Call Graph, Command Flow & Escape Hatches
description: CHAPTER 7 — Internal Call Graph, Command Flow & Escape Hatches
section: rawmongo-gridfs
docPath: 1.x/rawmongo/gridfs/graph
category: RawMongo Gridfs
chapter: 1
sourceFile: src/rawmongo/gridfs/bucket.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter explains how `GridFSBucket` collaborates with the adjacent RawMongo driver layers after you call its public methods. It focuses on the exact call graph from bucket method to `Collection`, `FindCursor`, `Db`, and `MongoClient.executeCommand(...)`, and it highlights which lower-level results the bucket keeps, ignores, or normalizes away. This is the chapter to use when you are wrapping `GridFSBucket`, debugging cross-layer behavior, or deciding where to drop below the bucket abstraction.

---

### **1. Why This Chapter Matters**

`GridFSBucket` looks high-level from the outside, but internally it is intentionally thin:

* construction only binds collection handles
* uploads are regular `Writable` streams that call `Collection.insertOne(...)`
* downloads are regular `Readable` streams that call `findOne(...)` and `find(...)`
* management methods are direct wrappers over `updateOne(...)`, `deleteOne(...)`, `deleteMany(...)`, `find(...)`, and `drop()`

That means the module’s real behavior is partly defined by adjacent driver code, not just by `bucket.js`.

> **Note**
> This chapter does not add new public API. It maps the existing bucket API onto the lower-level code paths that actually execute.

---

### **2. Where the Bucket Sits in the Stack**

#### **2.1 Layer map**

```text picker
Your code
   ↓
GridFSBucket
   ↓
Db.collection(name)
   ↓
Collection / FindCursor
   ↓
MongoClient.executeCommand(dbName, command, options)
   ↓
ConnectionPool.acquire()
   ↓
conn.command(...)
```

#### **2.2 What each layer owns**

| Layer          | What it owns                                                                                  | What it does not own                               |
| -------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `GridFSBucket` | chunking logic, filename-revision selection, metadata/chunk collection names, stream wrappers | connection pooling, wire protocol, cursor batching |
| `Db`           | collection construction, database-level commands                                              | file-specific behavior                             |
| `Collection`   | CRUD command construction and normalized result shapes                                        | chunking policy, filename revision policy          |
| `FindCursor`   | lazy execution, async iteration, batching, `getMore`, projection/sort/skip/limit modifiers    | bucket-level file semantics                        |
| `MongoClient`  | pool acquisition, command dispatch, session/transaction injection                             | bucket naming, file layout                         |

---

### **3. Constructor Call Path**

#### **3.1 What `new GridFSBucket(db, options)` actually does**

The constructor in `bucket.js`:

1. stores `db`
2. computes `bucketName` and `chunkSize`
3. calls `db.collection(...)` twice
4. stores the resulting `Collection` instances as `filesCollection` and `chunksCollection`

`Db.collection(name)` itself does not talk to the server. It just returns a new `Collection(this, name, options)`.

#### **3.2 Consequence**

Creating a bucket object is cheap and local:

* no `find`
* no `insert`
* no `drop`
* no pool acquisition
* no connectivity check

##### **Operational meaning**

You can create a bucket instance even if the client is not connected yet. The failure point is later, when one of the collection helpers eventually reaches `MongoClient.executeCommand(...)`.

> **Warning**
> Construction success is **not** proof that the database is reachable.

---

### **4. End-to-End Call Graph by Public Method**

#### **4.1 Overview table**

| Bucket method                   | Immediate adjacent calls                                                                                              | Lower-level command path                                                                                   | What the bucket uses from the result                                         |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `openUploadStream(...)`         | delegates to `openUploadStreamWithId(new ObjectId(), ...)`                                                            | same as `openUploadStreamWithId(...)`                                                                      | only the returned `Writable`                                                 |
| `openUploadStreamWithId(...)`   | `chunksCollection.insertOne(...)`, then `filesCollection.insertOne(...)`                                              | `Collection.insertOne()` → `insertMany()` → `execute()` → `MongoClient.executeCommand()`                   | chunk insert result ignored; metadata insert only checked for `acknowledged` |
| `openDownloadStream(id)`        | `filesCollection.findOne(...)`, then `chunksCollection.find(...).sort(...)`                                           | `findOne()` uses `FindCursor.limit(1).next().close()`; chunk stream uses `FindCursor.next()` / `getMore()` | metadata existence only; then raw chunk docs                                 |
| `openDownloadStreamByName(...)` | `filesCollection.find(...).sort(...).skip(...).limit(1)`, then `close()`, then `chunksCollection.find(...).sort(...)` | filename cursor executes a `find`; chunk stream uses `FindCursor.next()` / `getMore()`                     | selected file `_id`; chunk docs                                              |
| `delete(id)`                    | `filesCollection.deleteOne(...)`, then `chunksCollection.deleteMany(...)`                                             | `_delete()` → `execute()` → `MongoClient.executeCommand()`                                                 | `deletedCount` from first delete only                                        |
| `rename(id, newName)`           | `filesCollection.updateOne(...)`                                                                                      | `_update()` → `execute()` → `MongoClient.executeCommand()`                                                 | `matchedCount` only                                                          |
| `find(filter, options)`         | `filesCollection.find(filter, options)`                                                                               | lazy `FindCursor` execution later                                                                          | entire raw cursor                                                            |
| `drop()`                        | `filesCollection.drop()`, `chunksCollection.drop()`                                                                   | `Collection.drop()` → `Db.dropCollection()` → `command({ drop: name })`                                    | nothing; all errors swallowed                                                |

#### **4.2 Key observation**

The bucket is selective about what it keeps from adjacent layers:

* it ignores many normalized fields that the driver computes
* it often uses only one field from a larger result
* in one case (`find`) it stops wrapping entirely and hands you the raw cursor

That behavior is a major part of the module’s design.

---

### **5. Upload Path: Exact Lower-Level Trace**

#### **5.1 Upload convenience path**

```text picker
openUploadStream(filename, options)
   ↓
new ObjectId()
   ↓
openUploadStreamWithId(id, filename, options)
   ↓
return Writable
```

No database command runs at stream creation time.

#### **5.2 First actual chunk write**

When the returned `Writable` receives data:

```text picker
Writable.write(chunk, encoding, callback)
   ↓
internalBuffer = Buffer.concat([internalBuffer, chunk])
   ↓
while internalBuffer.length >= chunkSize
   ↓
saveChunk(chunkToWrite)
   ↓
chunksCollection.insertOne(doc)
   ↓
Collection.insertOne(doc)
   ↓
Collection.insertMany([doc])
   ↓
Collection.execute(cmd)
   ↓
MongoClient.executeCommand(dbName, cmd, options)
```

#### **5.3 Important adjacent driver behavior**

##### **Chunk document `_id` assignment**

`GridFSBucket` does **not** assign `_id` to chunk documents. It builds chunk docs with:

* `files_id`
* `n`
* `data`

Then `Collection.insertMany(...)` mutates any document whose `_id` is missing and assigns a new `ObjectId`.

##### **Why this matters**

Each stored chunk document ends up with its own `_id`, but the bucket itself never reads or uses those chunk `_id` values later. Chunk ownership is entirely driven by `files_id` plus `n`.

#### **5.4 Metadata insert path**

At stream finalization:

```text picker
Writable.final(callback)
   ↓
optional final partial chunk insert
   ↓
filesCollection.insertOne(fileDoc)
   ↓
Collection.insertOne(fileDoc)
   ↓
Collection.insertMany([fileDoc])
   ↓
Collection.execute(cmd)
   ↓
MongoClient.executeCommand(...)
```

##### **What the bucket keeps**

From the metadata insert result, the bucket only checks:

* `res.acknowledged`

It does **not** use:

* `insertedId`
* any raw command metadata
* any chunk insert result fields

#### **5.5 Upload result-shape filtering**

| Adjacent helper result                                            | Computed by driver | Used by bucket? | Notes                             |
| ----------------------------------------------------------------- | ------------------ | --------------- | --------------------------------- |
| `insertOne()` for chunks returns `{ acknowledged, insertedId }`   | Yes                | No              | bucket ignores it entirely        |
| `insertOne()` for metadata returns `{ acknowledged, insertedId }` | Yes                | Partly          | bucket checks only `acknowledged` |
| raw insert command response                                       | Yes                | No              | hidden behind collection helpers  |

> **Note**
> The bucket’s upload success signal is stream completion, not a returned MongoDB result object.

---

### **6. Download Path: Exact Lower-Level Trace**

#### **6.1 Download by `_id`**

##### **Call graph**

```text picker
openDownloadStream(id)
   ↓
return Readable
   ↓
first read()
   ↓
filesCollection.findOne({ _id: id })
   ↓
Collection.find(filter, options)
   ↓
new FindCursor(...)
   ↓
.limit(1)
   ↓
cursor.next()
   ↓
cursor.close()
```

If the metadata exists:

```text picker
chunksCollection.find({ files_id: id }).sort({ n: 1 })
   ↓
new FindCursor(...)
   ↓
cursor.next()
   ↓
optional _getMore()
   ↓
this.push(chunkDoc.data.buffer)
```

#### **6.2 Download by filename**

##### **Call graph**

```text picker
openDownloadStreamByName(filename, options)
   ↓
return Readable
   ↓
first read()
   ↓
filesCollection.find({ filename })
   ↓
.sort({ uploadDate: sortOrder })
   ↓
.skip(skip)
   ↓
.limit(1)
   ↓
fileCursor.next()
   ↓
fileCursor.close()
```

Then:

```js picker
chunksCollection.find({ files_id: fileDoc._id }).sort({ n: 1 })
   ↓
chunk cursor next() / getMore()
   ↓
this.push(chunkDoc.data.buffer)
```

#### **6.3 What the bucket ignores during download**

| Available metadata   | Used by download path?               | Why it matters                                                       |
| -------------------- | ------------------------------------ | -------------------------------------------------------------------- |
| `length`             | No                                   | bucket does not validate streamed byte count against metadata length |
| `chunkSize`          | No                                   | bucket trusts stored chunk ordering, not metadata chunk size         |
| `metadata`           | No                                   | metadata is not exposed by download streams                          |
| `uploadDate`         | Only for filename revision selection | not used after a file is selected                                    |
| chunk document `_id` | No                                   | stream uses only `data.buffer`                                       |

#### **6.4 Readable stream implementation detail**

The custom `read(size)` method does not use the `size` argument. The stream pushes one stored chunk document’s buffer at a time. That means stored chunk boundaries, not requested read size, determine what the bucket emits from MongoDB.

> **Important internal detail**
> This is an implementation detail, not a public API promise, but it explains why downstream consumers see one push per stored chunk in the current code.

---

### **7. Management Methods: Exact Lower-Level Trace**

#### **7.1 `delete(id)`**

##### **Call graph**

```text picker
bucket.delete(id)
   ↓
filesCollection.deleteOne({ _id: id })
   ↓
Collection._delete(...)
   ↓
Collection.execute(...)
   ↓
MongoClient.executeCommand(...)
```

If `deletedCount !== 0`, then:

```text picker
chunksCollection.deleteMany({ files_id: id })
   ↓
Collection._delete(...)
   ↓
Collection.execute(...)
   ↓
MongoClient.executeCommand(...)
```

##### **What the bucket keeps**

| Result                      | Used? |
| --------------------------- | ----- |
| metadata `deletedCount`     | Yes   |
| chunk `deletedCount`        | No    |
| raw delete command metadata | No    |

#### **7.2 `rename(id, newName)`**

##### **Call graph**

```text picker
bucket.rename(id, newName)
   ↓
filesCollection.updateOne({ _id: id }, { $set: { filename: newName } })
   ↓
Collection._update(...)
   ↓
Collection.execute(...)
   ↓
MongoClient.executeCommand(...)
```

##### **What the bucket keeps**

| Result          | Used? |
| --------------- | ----- |
| `matchedCount`  | Yes   |
| `modifiedCount` | No    |
| `upsertedId`    | No    |
| `upsertedCount` | No    |

##### **Meaning**

The bucket defines rename success as **“a document matched”**, not **“a document changed.”**

#### **7.3 `find(filter, options)`**

##### **Call graph**

```text picker
bucket.find(filter, options)
   ↓
filesCollection.find(filter, options)
   ↓
new FindCursor(client, namespace, filter, options)
```

No command runs yet. Real execution starts later, when the cursor is consumed.

#### **7.4 `drop()`**

##### **Call graph**

```text picker
bucket.drop()
   ↓
filesCollection.drop()
   ↓
Collection.drop()
   ↓
Db.dropCollection(name)
   ↓
Db.command({ drop: name })
   ↓
MongoClient.executeCommand(...)
   ↓
.catch(() => {})
```

Then the same for the chunks collection.

##### **Meaning**

`drop()` is the most aggressive example of result filtering in the module:

* the bucket does not inspect the drop result
* the bucket does not return the drop result
* the bucket suppresses every drop rejection

---

### **8. Command Construction Shapes the Bucket Relies On**

This section matters when you need to predict which command families a bucket operation will ultimately issue.

#### **8.1 Insert command family**

`Collection.insertOne()` is implemented through `insertMany([doc])`, which builds an `insert` command for the target collection.

##### **Bucket consequences**

* every chunk write is an `insert` operation
* final metadata persistence is another `insert`
* chunk docs without `_id` get one injected by the collection layer

#### **8.2 Update command family**

`Collection.updateOne()` becomes an `update` command with one entry in `updates`.

##### **Bucket consequence**

`rename()` uses the ordinary update path. There is no special rename-specific command or shortcut.

#### **8.3 Delete command family**

`deleteOne()` and `deleteMany()` both go through `_delete()` and become `delete` commands with different `limit` values.

##### **Bucket consequence**

`delete(id)` is two separate delete commands, not one atomic combined action.

#### **8.4 Find and getMore command family**

`Collection.find()` creates a `FindCursor`. `FindCursor` lazily builds a `find` command, executes it on first consumption, then issues `getMore` commands as needed.

##### **Bucket consequences**

* bucket construction is cheap
* creating a download stream is cheap
* metadata-only `find()` is cheap until you consume the cursor
* downloads and metadata browsing inherit cursor batching behavior from the driver layer

---

### **9. Laziness Boundaries**

#### **9.1 What is eager**

| Action                                 | Eager?                    | Why                                      |
| -------------------------------------- | ------------------------- | ---------------------------------------- |
| `new GridFSBucket(...)`                | No server I/O             | constructor only binds collections       |
| `bucket.find(...)`                     | No server I/O             | returns a raw cursor                     |
| `bucket.openDownloadStream(...)`       | No server I/O at creation | cursor setup is deferred                 |
| `bucket.openDownloadStreamByName(...)` | No server I/O at creation | file selection waits for first read      |
| `bucket.openUploadStream(...)`         | No server I/O at creation | insert happens only when data is written |

#### **9.2 What is lazy**

| Boundary                           | Trigger                                                             |
| ---------------------------------- | ------------------------------------------------------------------- |
| upload chunk inserts               | first `write(...)` with enough buffered data                        |
| final metadata insert              | stream `final(...)`                                                 |
| download metadata existence lookup | first `read()`                                                      |
| chunk cursor creation              | first `read()` after metadata selection                             |
| metadata `find()` command          | first cursor consumption (`next`, `toArray`, async iteration, etc.) |
| `getMore`                          | batch exhaustion                                                    |

#### **9.3 Practical takeaway**

If you are instrumenting or wrapping the bucket, the moment of object creation is not the moment of I/O. The bucket’s behavior is stream-driven and cursor-driven.

---

### **10. Mutation and Ownership Boundaries**

#### **10.1 Objects the bucket creates and owns**

| Object                      | Owner               | Notes                                                  |
| --------------------------- | ------------------- | ------------------------------------------------------ |
| `fileDoc` metadata object   | bucket method       | includes caller-provided `_id`, `filename`, `metadata` |
| chunk doc objects           | bucket method       | no `_id` assigned by bucket                            |
| upload-local buffer state   | returned `Writable` | not shared across bucket methods                       |
| download-local cursor state | returned `Readable` | one closure per stream                                 |

#### **10.2 Objects mutated by adjacent layers**

| Object                                  | Mutated by                   | How                                                                                                    |
| --------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------ |
| chunk doc passed to `insertOne()`       | `Collection.insertMany(...)` | `_id` injected if missing                                                                              |
| metadata doc passed to `insertOne()`    | `Collection.insertMany(...)` | `_id` would be injected only if missing; bucket already supplies one                                   |
| `options` object passed to `FindCursor` | cursor modifier methods      | `batchSize`, `comment`, `collation`, `readConcern`, `readPref`, `tailable`, etc. mutate `this.options` |

#### **10.3 Objects *not* mutated by bucket code**

| Input                          | Mutated by bucket?        | Notes                                |
| ------------------------------ | ------------------------- | ------------------------------------ |
| constructor `options`          | No                        | only read                            |
| upload `options`               | No                        | only `options.metadata` is read      |
| download-by-name `options`     | No                        | only `options.revision` is read      |
| `filter` passed to `find(...)` | No direct bucket mutation | but the raw cursor keeps a reference |

> **Warning**
> Once you call `bucket.find(...)`, you are in raw cursor territory. Shared `options` objects can be mutated later by cursor methods.

---

### **11. Escape Hatches Intentionally Left Open**

`GridFSBucket` is not trying to seal you inside one abstraction. The source leaves several practical escape hatches open.

#### **11.1 Raw collection handles on the bucket instance**

The bucket stores these instance properties openly:

* `filesCollection`
* `chunksCollection`

That means advanced callers can do things like:

* add indexes
* inspect raw chunk rows
* run maintenance cleanup
* query metadata without using `bucket.find(...)`

##### **Example uses**

```js
await bucket.chunksCollection.createIndex({ files_id: 1, n: 1 });
await bucket.filesCollection.createIndex({ filename: 1, uploadDate: -1 });
```

#### **11.2 Drop below the bucket through `db.collection(...)`**

Because the bucket is built on collection names derived from `bucketName`, you can always reconstruct those handles yourself:

```js
const files = db.collection(`${bucket.bucketName}.files`);
const chunks = db.collection(`${bucket.bucketName}.chunks`);
```

#### **11.3 Raw metadata cursor from `find(...)`**

This is the cleanest built-in escape hatch:

```js
const cursor = bucket.find({ "metadata.ownerId": "u1" })
  .project({ filename: 1, uploadDate: 1 })
  .sort({ uploadDate: -1 })
  .limit(10);
```

The bucket stops wrapping at this point and gives you full cursor mechanics.

> **Tip**
> For metadata-heavy applications, `find(...)` is the intended low-friction bridge from file storage workflows to driver-level query control.

---

### **12. Stable API vs Cross-Layer Fragility**

#### **12.1 Safe public contracts**

These are the bucket-level behaviors you can rely on from this module:

* constructor binds `${bucketName}.files` and `${bucketName}.chunks`
* uploads return `Writable`
* downloads return `Readable`
* `delete()` and `rename()` resolve or throw
* `find()` returns a raw metadata cursor
* `drop()` attempts to drop both bucket collections

#### **12.2 Important but less stable internal details**

These are visible and useful, but better treated as implementation details:

* one `push(...)` per stored chunk in current download code
* use of `Buffer.concat(...)` and `subarray(...)`
* ignored `size` parameter in the custom `read(size)` functions
* ignoring `modifiedCount`, chunk delete counts, and most raw command metadata
* open instance properties for `filesCollection` and `chunksCollection`

#### **12.3 Cross-layer fragility points**

These are the places where bucket behavior depends most directly on adjacent driver code:

| Fragility point                                                                | Why it matters                                         |
| ------------------------------------------------------------------------------ | ------------------------------------------------------ |
| `Collection.insertMany(...)` auto-assigns `_id`                                | affects stored chunk document shape                    |
| `FindCursor` lazy execution and batching                                       | affects download timing and metadata query timing      |
| `Collection.findOne()` is implemented through `find().limit(1).next().close()` | affects how existence checks behave                    |
| `MongoClient.executeCommand(...)` is the real connectivity boundary            | constructor success does not imply operational success |
| `drop()` relies on collection/database command helpers                         | all drop errors are hidden by the bucket               |

---

### **13. Summary**

`GridFSBucket` is best understood as a thin storage workflow layer over RawMongo’s regular driver components:

* `Db` gives it named collections
* `Collection` gives it insert, update, delete, and drop helpers
* `FindCursor` gives it lazy reads, revision selection, and metadata browsing
* `MongoClient.executeCommand(...)` is where all real database I/O happens

The bucket adds the file-specific rules:

* fixed bucket-local chunk size
* file metadata plus chunk split
* filename revision arithmetic
* metadata-first deletion
* metadata-only rename

Everything else comes from the adjacent driver layers. That is why this module is both easy to reason about and easy to drop below when you need more control.

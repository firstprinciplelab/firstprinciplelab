---
title: Mental Model
description: CHAPTER 1 — Introduction, Mental Model & Quick Start
section: rawmongo-gridfs
docPath: 1.x/rawmongo/gridfs/introduction
category: Mental Model
chapter: 1
sourceFile: src/rawmongo/gridfs/bucket.js
tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

> **Note**
> This chapter documents only the provided `GridFSBucket` source and uses adjacent RawMongo files only to explain how the class is obtained from a `Db` instance and how it is exported from the package entrypoint.    

### **Table of Contents**

| Section | Coverage                            |
| ------- | ----------------------------------- |
| 1       | Introduction                        |
| 2       | What problem this module solves     |
| 3       | When to use it vs not use it        |
| 4       | Mental model and lifecycle          |
| 5       | Public surface at a glance          |
| 6       | Quick start                         |
| 7       | Early operational notes and gotchas |
| 8       | Summary                             |

| Planned chapter | Coverage                                                                   |
| --------------- | -------------------------------------------------------------------------- |
| Chapter 2       | Exhaustive API reference — constructor, upload streams, download streams   |
| Chapter 3       | Exhaustive API reference — management methods, options, internal machinery |
| Chapter 4       | Recipes and real-world patterns                                            |
| Chapter 5       | Performance, troubleshooting, safety, compatibility, FAQ, appendix         |

---

### **1. Introduction**

`GridFSBucket` is RawMongo’s storage-and-streaming helper for file data. It sits above the driver’s `Db`/`Collection` layer and turns one database handle into a pair of bucket collections: `<bucketName>.files` for metadata and `<bucketName>.chunks` for binary chunk documents. The class returns Node `Writable` streams for upload, Node `Readable` streams for download, and provides a small management surface for delete, rename, metadata queries, and full bucket drop. It is exported as a public class from RawMongo’s main entrypoint.   

This module is for server-side code that already has a RawMongo `Db` instance and wants chunked file storage without manually managing `files` and `chunks` collections. It is not an ORM feature, not a query builder, and not a browser-safe abstraction. It depends on `node:stream`, `Buffer`, and BSON `ObjectId`/`Binary`. 

| Export         | Type  | Purpose                                                                      | Stable?                                                           |
| -------------- | ----- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `GridFSBucket` | Class | Chunked file storage helper backed by `<bucket>.files` and `<bucket>.chunks` | ⚠️ Public export; no separate stability policy is shown in source |

> **Note**
> The source comment says the class “adheres to GridFS spec” and confirms fixed-size chunking with a default of `255 * 1024` bytes. The code in this file proves fixed-size chunking, `files`/`chunks` collection naming, and filename-revision lookup behavior. It does **not** by itself prove full spec parity such as index creation, abort support, or broader metadata conventions. ✅ Confirmed for chunking and collection split. ⚠️ Needs verification for broader spec claims. 

---

### **2. What Problem Does This Module Solve?**

Applications often need to store binary content in MongoDB without building their own storage protocol. This module solves four concrete problems.

##### **2.1 Stream-friendly uploads**

Instead of asking you to create chunk documents manually, `GridFSBucket` accepts bytes through a `Writable` stream, accumulates them in memory until a configured chunk size is reached, writes chunk documents to `<bucket>.chunks`, and writes a metadata document to `<bucket>.files` at the end. 

##### **2.2 File metadata separated from file bytes**

The class stores metadata and bytes in different collections. That gives you a lightweight metadata query surface through `find()` while keeping binary payloads chunked and ordered separately. 

##### **2.3 Download by id or by filename revision**

The module can stream bytes back either by `_id` or by filename. Filename-based download supports a revision concept implemented by sorting on `uploadDate` and selecting one document with `skip()`/`limit(1)`. Default revision is `-1`, meaning latest. 

##### **2.4 Small operational helpers**

The same object can rename a file, delete a file plus its chunks, return metadata cursors, and drop the bucket collections. That keeps the common storage workflow in one place instead of scattering collection names throughout the codebase. 

---

### **3. When to Use It vs Not Use It**

#### **3.1 Use `GridFSBucket` when**

| Scenario                                                 | Use it? | Why                                                                      |
| -------------------------------------------------------- | ------- | ------------------------------------------------------------------------ |
| You need Node stream upload/download backed by MongoDB   | Yes     | This class returns `Writable` and `Readable` stream objects              |
| You want metadata in one collection and bytes in another | Yes     | The constructor binds `<bucket>.files` and `<bucket>.chunks` immediately |
| You already have a connected `MongoClient` and `Db`      | Yes     | The constructor requires a `Db`-like object with `.collection()`         |
| You want download by filename revision                   | Yes     | `openDownloadStreamByName()` implements revision selection               |

#### **3.2 Prefer nearby RawMongo alternatives when**

| Need                                                           | Better fit                       | Why                                                                           |
| -------------------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------- |
| Full control over raw storage commands                         | `Db.collection()` / `Collection` | This class deliberately narrows the surface to file storage workflows         |
| Session- or transaction-aware low-level operations             | Raw `Collection` calls           | This file does not expose session parameters on upload/download/delete/rename |
| Tiny binary payloads that comfortably fit in regular documents | Plain `Collection` documents     | Avoid the extra `.chunks` collection and chunking workflow                    |
| Query-builder or model semantics                               | `QueryBuilder` / `Model`         | This class is storage-oriented, not ORM-oriented                              |

#### **3.3 Do not use it when**

| Scenario                                                               | Why not                                                                                                         |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Browser or edge-only runtimes                                          | The file imports `node:stream` and relies on `Buffer`                                                           |
| You need automatic rollback of partial uploads                         | This implementation does not remove already-written chunks when a later step fails                              |
| You need the generated upload id from `openUploadStream()` immediately | The no-id variant generates an `ObjectId` internally but does not attach it to the returned stream in this file |
| You need per-upload chunk size overrides                               | Upload methods use `this.chunkSize`; upload `options` do not override it                                        |

> **Warning**
> If your requirement is “I need strict cleanup when upload fails halfway through,” this class is not enough on its own. It can leave orphaned chunks because chunk documents are inserted before the metadata document is written. 

---

### **4. Mental Model (How It Works Internally)**

#### **4.1 Where it sits in the RawMongo stack**

The class is not created from a URL or a pool directly. The flow is:

```js picker
MongoClient.connect()
        ↓
client.db("mydb")
        ↓
new GridFSBucket(db, options)
        ↓
db.collection("<bucket>.files")
db.collection("<bucket>.chunks")
        ↓
Collection.find / insertOne / updateOne / deleteOne / drop
```

A `Db` instance supplies `.collection(name)`, and RawMongo’s package entrypoint re-exports `GridFSBucket` so it can be imported directly from the main module surface.   

#### **4.2 Persistent data model**

`GridFSBucket` writes two kinds of documents.

| Collection        | Shape written by this file                                   | Purpose                            |
| ----------------- | ------------------------------------------------------------ | ---------------------------------- |
| `<bucket>.files`  | `{ _id, length, chunkSize, uploadDate, filename, metadata }` | One document per stored file       |
| `<bucket>.chunks` | `{ files_id, n, data: Binary(...) }`                         | Ordered binary chunks for one file |

Important details:

* `n` starts at `0` and increments for each saved chunk.
* `data` is wrapped in BSON `Binary`.
* `metadata` is stored as `options.metadata || null`.
* `uploadDate` is always `new Date()` at stream finalization time. 

#### **4.3 Bucket instance state**

The constructor computes and caches all bucket-local handles up front.

| Field              | Kind           | Meaning                        | Notes                        |
| ------------------ | -------------- | ------------------------------ | ---------------------------- |
| `db`               | Instance field | The supplied database handle   | Must support `.collection()` |
| `bucketName`       | Instance field | Prefix for storage collections | Default is `"fs"`            |
| `chunkSize`        | Instance field | Fixed upload chunk size        | Default is `255 * 1024`      |
| `filesCollection`  | Instance field | Metadata collection handle     | Created once in constructor  |
| `chunksCollection` | Instance field | Chunk collection handle        | Created once in constructor  |

Because those collection handles are created in the constructor, changing `bucketName` later does not rebind them. The effective bucket is fixed when the instance is created. 

#### **4.4 Upload lifecycle**

Upload is implemented as a plain Node `Writable`.

```js picker
incoming bytes
    ↓
internalBuffer = Buffer.concat([internalBuffer, chunk])
    ↓
while internalBuffer.length >= chunkSize
    ↓
insertOne({ files_id, n, data: Binary(bytes) }) into <bucket>.chunks
    ↓
on final()
    ↓
write remaining partial chunk (if any)
    ↓
insertOne(file metadata) into <bucket>.files
```

Three facts matter operationally:

1. Full chunks are persisted before metadata.
2. Total file length is counted from incoming stream chunk lengths.
3. Metadata is written only during `final(callback)`. 

#### **4.5 Download lifecycle**

Download is implemented as a plain Node `Readable` with lazy cursor initialization on first read.

##### **By id**

```js picker
first read()
    ↓
findOne({ _id: id }) in <bucket>.files
    ↓
if missing → emit "error" with FileNotFound
    ↓
create cursor on <bucket>.chunks where files_id = id
    ↓
sort by { n: 1 }
    ↓
cursor.next() → push chunkDoc.data.buffer
    ↓
no more chunks → push(null)
```

##### **By filename**

```js picker
first read()
    ↓
find matching metadata doc in <bucket>.files
    ↓
sort by uploadDate asc/desc based on revision
    ↓
skip(...) and limit(1)
    ↓
close the temporary file-selection cursor
    ↓
create chunk cursor for selected _id
    ↓
stream chunkDoc.data.buffer in n-order
```

Revision behavior is implemented like this:

| `revision` value | Meaning in code             |
| ---------------- | --------------------------- |
| `0`              | Oldest matching file        |
| `1`              | Second-oldest matching file |
| `-1`             | Latest matching file        |
| `-2`             | Second-latest matching file |

That behavior comes from `sortOrder` being `-1` for negative revisions and `1` otherwise, with `skip` computed from `revision` accordingly. 

#### **4.6 Public API vs internal machinery**

##### **Public API**

The public class surface is the constructor plus eight instance methods:

* `openUploadStream`
* `openUploadStreamWithId`
* `openDownloadStream`
* `openDownloadStreamByName`
* `delete`
* `rename`
* `find`
* `drop` 

##### **Important internal machinery**

The class depends on a few implementation details that explain the behavior users see:

* `internalBuffer` accumulates bytes until enough data exists for a full chunk.
* `saveChunk()` wraps raw bytes in BSON `Binary` and inserts them into `.chunks`.
* `chunkIndex` determines chunk order.
* `totalLength` becomes the stored `length` in the metadata document.
* Download cursors are created lazily on the first `read()`, not when the stream object is created. 

##### **Not part of the stable API**

These details explain behavior but should not be treated as a compatibility promise:

* The closure variable names used inside the returned streams
* The exact buffering strategy (`Buffer.concat` plus `subarray`)
* The fact that filename revision selection is implemented with a temporary cursor and then closed before chunk streaming begins
* The fact that `drop()` swallows all collection-drop errors, not only “namespace not found” cases 

---

### **5. Public Surface at a Glance**

#### **5.1 Class member map**

| Member                                           | Kind         | Purpose                                                               | Returns                 | Notes                                          |
| ------------------------------------------------ | ------------ | --------------------------------------------------------------------- | ----------------------- | ---------------------------------------------- |
| `constructor(db, options?)`                      | Constructor  | Bind a bucket to one `Db` and derive `.files` / `.chunks` collections | `GridFSBucket` instance | Not chainable                                  |
| `openUploadStream(filename, options?)`           | Method       | Start an upload with a generated `ObjectId`                           | `Writable`              | Generated id is not exposed by this file       |
| `openUploadStreamWithId(id, filename, options?)` | Method       | Start an upload with a caller-supplied id                             | `Writable`              | Recommended when caller needs the id later     |
| `openDownloadStream(id)`                         | Method       | Download by file `_id`                                                | `Readable`              | Emits `FileNotFound: <id>` on missing metadata |
| `openDownloadStreamByName(filename, options?)`   | Method       | Download by filename revision                                         | `Readable`              | Default revision is latest (`-1`)              |
| `delete(id)`                                     | Async method | Delete metadata, then delete chunks                                   | `Promise<void>`         | Throws if metadata doc is missing              |
| `rename(id, newName)`                            | Async method | Update stored filename                                                | `Promise<void>`         | Throws if no metadata doc matches              |
| `find(filter?, options?)`                        | Method       | Query metadata documents                                              | `FindCursor`            | Metadata only; no file bytes                   |
| `drop()`                                         | Async method | Drop both bucket collections                                          | `Promise<void>`         | Suppresses all drop errors                     |

> **Note**
> No method on `GridFSBucket` returns `this`. This is a service-style class, not a chainable helper. Its methods return streams, promises, or a cursor. 

#### **5.2 Constructor options used by this file**

| Option       | Type     |      Default | Meaning                          | Notes                                                                  |
| ------------ | -------- | -----------: | -------------------------------- | ---------------------------------------------------------------------- |
| `bucketName` | `string` |       `"fs"` | Prefix for storage collections   | `""` falls back to `"fs"` because the code uses <code>bucketName &#124;&#124; "fs"</code> |
| `chunkSize`  | `number` | `255 * 1024` | Fixed upload chunk size in bytes | `0` falls back to default; no validation is performed                  |

#### **5.3 Upload options actually consumed by this file**

| Option     | Type  | Default | Meaning                                    | Notes                                                        |
| ---------- | ----- | ------: | ------------------------------------------ | ------------------------------------------------------------ |
| `metadata` | `any` |  `null` | Extra metadata stored in the file document | Stored as <code>options.metadata &#124;&#124; null</code>; falsy values become `null` |

All other upload option properties are ignored by the code shown here. In particular, upload methods do **not** read `options.chunkSize`. 

#### **5.4 Download-by-name options actually consumed by this file**

| Option     | Type     | Default | Meaning                             | Notes                                                                    |
| ---------- | -------- | ------: | ----------------------------------- | ------------------------------------------------------------------------ |
| `revision` | `number` |    `-1` | Which filename revision to download | Negative values count from newest; non-negative values count from oldest |


#### **5.5 Events**

`GridFSBucket` itself is **not** an `EventEmitter`. The returned `Readable` and `Writable` objects follow standard Node stream events. The class adds no custom class-level events of its own. Missing-file download paths emit `"error"` on the returned `Readable`. 

---

### **6. Quick Start**

#### **6.1 Smallest useful native example**

The repository entrypoint exports `MongoClient`, `GridFSBucket`, and `ObjectId`, so the example below uses that surface directly. 

```js picker
import { MongoClient, GridFSBucket, ObjectId } from "#rawmongo";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createWriteStream } from "node:fs";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();
const bucket = new GridFSBucket(db, { bucketName: "uploads" });

const fileId = new ObjectId();

// Upload one file
await pipeline(
  Readable.from(["Hello from RawMongo GridFSBucket\n"]),
  bucket.openUploadStreamWithId(fileId, "hello.txt", {
    metadata: { contentType: "text/plain" }
  })
);

console.log("Stored file id:", String(fileId));

// Query metadata only
const fileDoc = await bucket.find({ _id: fileId }).limit(1).next();
console.log(fileDoc.filename, fileDoc.length, fileDoc.metadata);

// Download latest revision by filename
await pipeline(
  bucket.openDownloadStreamByName("hello.txt"),
  createWriteStream("./hello.txt")
);

await client.close();
```

##### **Expected behavior**

* One metadata document is written to `uploads.files`.
* One or more chunk documents are written to `uploads.chunks`.
* `bucket.find(...)` returns metadata only.
* `openDownloadStreamByName("hello.txt")` downloads the latest matching revision because the default revision is `-1`. 

#### **6.2 Why the quick start uses `openUploadStreamWithId()`**

`openUploadStream()` generates a new `ObjectId()` internally and delegates to `openUploadStreamWithId()`. In this implementation, the returned `Writable` is **not** decorated with that generated id. If your application needs to refer to the stored file immediately after upload, supplying the id yourself is the reliable path. 

> **Tip**
> Treat `openUploadStream()` as the convenience variant and `openUploadStreamWithId()` as the operationally explicit variant.

#### **6.3 Higher-level ORM example**

Not applicable in the provided codebase. There is no model-layer wrapper around `GridFSBucket` in the supplied module set. `GridFSBucket` is already the storage-specific abstraction above raw collections.

---

### **7. Early Operational Notes and Gotchas**

These are the most important behaviors to understand before using the class in production. They all come directly from the code.

| Gotcha                                                      | What the code does                                                                                                                                 | Why it matters                                                               |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Auto-generated upload id is hidden                          | `openUploadStream()` creates `new ObjectId()` internally and returns only the stream                                                               | You cannot recover that id from the returned object based on this file alone |
| Metadata is written last                                    | Chunks are inserted before the file document                                                                                                       | A failed final metadata insert can leave orphaned chunks                     |
| Failed or aborted uploads are not rolled back               | No cleanup routine deletes already-written chunks on stream failure                                                                                | You need your own remediation strategy if partial uploads matter             |
| Missing-file download is an error event, not a return value | The `Readable` emits `new Error(\`FileNotFound: ...`)`                                                                                             | Consumers must attach an `"error"` listener or use `pipeline()`              |
| `find()` only queries metadata                              | It delegates to `filesCollection.find(filter, options)`                                                                                            | It does not inspect or return chunk bytes                                    |
| Per-upload chunk size is unsupported                        | Upload methods use `this.chunkSize` from the bucket instance                                                                                       | Changing upload `options` does not affect chunking                           |
| `drop()` hides all drop failures                            | Both `drop()` calls end with `.catch(() => {})`                                                                                                    | Operational errors can be silently suppressed                                |
| Early-destroy download cleanup is not customized            | The file-selection cursor in `openDownloadStreamByName()` is explicitly closed, but the main chunk stream has no custom teardown hook in this file | Early cancellation behavior is narrower than a fully managed stream wrapper  |

> **Warning**
> `delete(id)` deletes the metadata document first and throws `FileNotFound: <id>` if it does not exist. That means it will **not** clean up orphaned chunks when the file metadata is already missing. 

> **Note**
> This module does not create indexes in the constructor. Any bucket index strategy has to be handled elsewhere. The code shown here only binds collection handles and performs CRUD against them. 

---

### **8. Summary**

`GridFSBucket` is a focused, Node-only file storage helper for RawMongo. It binds one `Db` to a pair of collections, stores bytes as ordered BSON `Binary` chunks, stores file metadata separately, and exposes upload/download streams plus a minimal management API. The design is intentionally small and direct: helpful for real stream-backed storage workflows, but not a full spec wrapper and not a transaction-aware or rollback-aware storage subsystem by itself.  
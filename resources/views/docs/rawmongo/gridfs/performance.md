---
title: Performance
description: CHAPTER 5 — Performance, Troubleshooting, Security, Compatibility, FAQ & Appendix
section: rawmongo-gridfs
docPath: 1.x/rawmongo/gridfs/performance
category: Performance
chapter: 1
sourceFile: src/rawmongo/gridfs/bucket.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---


This chapter covers the operational reality of `GridFSBucket`: what it costs, how to tune it safely, how to diagnose failures, where the safety boundaries are, and which assumptions are actually supported by the supplied code. Where guidance is an inference from query shape rather than an explicit bucket feature, it is labeled that way.

---

### **1. Performance Characteristics & Optimization Guidance**

#### **1.1 Performance profile at a glance**

`GridFSBucket` is intentionally thin. It does not batch file writes into one MongoDB command, does not open transactions, does not auto-create indexes, and does not add its own caching layer. Performance therefore comes mostly from three things:

1. how many chunks a file becomes
2. how many metadata queries you perform
3. how the underlying RawMongo cursor and connection pool behave (`bucket.js` L47-L119, L131-L213; `cursor.js` L163-L232; `mongo_client.js` L52-L68, L128-L161)

#### **1.2 Operation cost table**

| Operation                            | Network / command shape                                                                    | Performance notes                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `new GridFSBucket(db, options)`      | **0 immediate commands**                                                                   | Constructor only binds collection handles via `db.collection(...)` |
| `openUploadStreamWithId(...)`        | **1 insert per written chunk** + **1 metadata insert at finalization**                     | Cost grows with chunk count                                        |
| `openUploadStream(...)`              | same as above                                                                              | Adds only internal `ObjectId` generation                           |
| `openDownloadStream(id)`             | **1 metadata lookup** + **1 chunk cursor initialization** + **getMore as needed**          | No DB command runs until the stream is actually read               |
| `openDownloadStreamByName(filename)` | **1 filename-selection query** + **1 chunk cursor initialization** + **getMore as needed** | Slightly more expensive than id-based download                     |
| `delete(id)`                         | **2 commands**                                                                             | Metadata delete first, chunk delete second                         |
| `rename(id, newName)`                | **1 update command**                                                                       | Metadata only                                                      |
| `find(filter, options)`              | **0 until cursor consumption**; then **find** + **getMore as needed**                      | Lazy cursor execution                                              |
| `drop()`                             | **up to 2 drop commands**                                                                  | Each drop rejection is swallowed                                   |

This comes directly from the bucket methods and the adjacent collection/cursor implementations. (`bucket.js` L17-L23, L57-L64, L95-L109, L131-L160, L174-L213, L223-L259; `collection.js` L41-L49, L91-L127, L185-L225, L235-L288, L551-L553; `cursor.js` L70-L104, L163-L232)

#### **1.3 Upload cost model**

##### **What the code does**

Upload writes are chunk-by-chunk:

* incoming bytes are appended to `internalBuffer`
* full chunks are written one at a time with `chunksCollection.insertOne(...)`
* the final metadata document is inserted once in `final(...)` (`bucket.js` L53-L64, L67-L84, L92-L109)

##### **Practical implication**

Approximate chunk count:

```text picker
chunks ≈ ceil(fileLength / bucket.chunkSize)
```

So an upload performs roughly:

```text picker
chunk inserts + 1 metadata insert
```

Examples:

| File size | Bucket chunk size | Approx. chunk inserts | Metadata inserts | Total inserts |
| --------: | ----------------: | --------------------: | ---------------: | ------------: |
|       0 B |            255 KB |                     0 |                1 |             1 |
|    100 KB |            255 KB |                     1 |                1 |             2 |
|    600 KB |            255 KB |                     3 |                1 |             4 |
|     10 MB |            255 KB |                    41 |                1 |            42 |

> **Note**
> Empty uploads still write a metadata document with `length: 0`, but they do not write a chunk unless `internalBuffer.length > 0` at finalization. (`bucket.js` L95-L107)

#### **1.4 Download cost model**

##### **Download by `_id`**

The stream is lazy. No database work happens until the first `read()` call. On first read it:

1. verifies metadata exists with `findOne({ _id: id })`
2. opens a chunk cursor on `{ files_id: id }`
3. sorts by `{ n: 1 }`
4. streams one chunk document at a time (`bucket.js` L135-L155)

##### **Download by filename**

This adds a filename-revision lookup first:

1. `find({ filename }).sort({ uploadDate }).skip(...).limit(1)`
2. `next()` the chosen metadata row
3. close the temporary file cursor
4. open the chunk cursor for the selected `_id` (`bucket.js` L178-L199)

##### **Practical implication**

* id-based download is the cheaper lookup path
* name-based download has one extra selection step
* deeper revisions require larger `skip(...)` values, which is a reason to prefer id-based access for hot paths

> **Inferred optimization**
> Because `openDownloadStreamByName(...)` uses `sort(...).skip(...).limit(1)`, selecting older revisions becomes less attractive as the number of same-name revisions grows. For heavily versioned files, store and reuse `_id` values when possible. (`bucket.js` L180-L188)

#### **1.5 Memory behavior**

#### **Upload path**

| Behavior            | What the code proves                                                                                    | Why it matters                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Accumulation buffer | `internalBuffer` starts as `Buffer.alloc(0)` and grows through `Buffer.concat([internalBuffer, chunk])` | Small frequent writes create more concatenation cycles        |
| Chunk flushing      | Full chunks are sliced out with `subarray(...)` and inserted immediately                                | The upload does not wait for the full file to exist in memory |
| Last partial chunk  | Buffered until `final(...)`                                                                             | A partially filled chunk remains in memory until stream end   |

(`bucket.js` L53-L54, L67-L84, L92-L97)

#### **Download path**

| Behavior                   | What the code proves                                            | Why it matters                                      |
| -------------------------- | --------------------------------------------------------------- | --------------------------------------------------- |
| Lazy initialization        | No cursor until first `read()`                                  | Cheap to create streams you may not consume         |
| One-chunk push model       | The stream pushes `chunkDoc.data.buffer` one chunk at a time    | Bucket layer stays streaming-oriented               |
| Cursor batching underneath | RawMongo cursor loads batches and lazily deserializes BSON docs | Performance depends partly on cursor batch behavior |

(`bucket.js` L133-L155, L172-L206; `cursor.js` L70-L104, L163-L232)

#### **Metadata query path**

`bucket.find(...)` returns a raw `FindCursor`. That cursor:

* executes lazily on first consumption
* stores the active batch in memory
* clears the batch array after it is consumed
* deserializes lazily when documents are retrieved (`cursor.js` L70-L104, L163-L195)

That makes metadata browsing reasonably efficient, but `toArray()` still materializes the full result set into memory.

> **Tip**
> Use async iteration or `limit(...)` for large metadata listings. Reserve `toArray()` for bounded result sets.

#### **1.6 Optimization guidance**

#### **A. Pick chunk size at bucket construction time**

`chunkSize` is a bucket-level setting stored on the instance. Upload methods do not read an upload-specific chunk size override. (`bucket.js` L19-L20, L47-L49)

Use separate bucket instances when workloads differ materially:

```js picker
const docsBucket = new GridFSBucket(db, {
  bucketName: "docs",
  chunkSize: 255 * 1024
});

const mediaBucket = new GridFSBucket(db, {
  bucketName: "media",
  chunkSize: 1024 * 1024
});
```

#### **B. Prefer id-based access for hot paths**

`openDownloadStream(id)` does one metadata existence lookup and then opens the chunk cursor. `openDownloadStreamByName(...)` adds a filename/revision lookup first. (`bucket.js` L139-L147, L180-L199)

#### **C. Keep metadata queries narrow**

Use the raw cursor features already returned by `find(...)`:

```js picker
const rows = await bucket
  .find({ "metadata.userId": "user-123" })
  .project({ filename: 1, uploadDate: 1, length: 1 })
  .sort({ uploadDate: -1 })
  .limit(20)
  .toArray();
```

This is the intended optimization surface for metadata-heavy applications. (`bucket.js` L249-L250; `cursor.js` L310-L324)

#### **D. Use `pipeline()` for stream consumption**

The bucket methods return ordinary Node streams. `pipeline()` gives you backpressure-aware composition and turns stream failures into promise rejections. The bucket adds no custom recovery layer above Node stream semantics. (`bucket.js` L66-L119, L135-L213)

#### **E. Tune concurrency at the client layer, not the bucket layer**

`GridFSBucket` has no pool settings of its own. Pool sizing is configured by `MongoClient.connect()` through URI query params or client options:

* `minPoolSize`
* `maxPoolSize` (`mongo_client.js` L52-L68)

#### **F. Optional manual indexes inferred from query shape**

> **🧪 Inferred optimization**
> The bucket does not create indexes in its constructor. The recommendations below are inferred from the bucket’s actual query patterns, not from bucket-side index creation code. (`bucket.js` L17-L23, L141-L147, L184-L199, L249-L250)

Suggested starting points:

```js picker
await db.collection("uploads.chunks").createIndex({ files_id: 1, n: 1 });
await db.collection("uploads.files").createIndex({ filename: 1, uploadDate: -1 });
```

Why these are natural fits:

| Query shape in bucket code                                       | Candidate index                                  |
| ---------------------------------------------------------------- | ------------------------------------------------ |
| `find({ files_id }).sort({ n: 1 })`                              | `{ files_id: 1, n: 1 }`                          |
| `find({ filename }).sort({ uploadDate: ±1 }).skip(...).limit(1)` | `{ filename: 1, uploadDate: 1/-1 }`              |
| application-specific metadata queries                            | index the metadata fields you actually filter on |

The index APIs exist on the underlying `Collection` class. (`collection.js` L294-L335)

---

### **2. Debugging & Troubleshooting**

#### **2.1 What you can inspect safely**

There are no custom bucket-level debug hooks, no bucket-level events, and no observer subsystem in this file. Safe inspection therefore comes from instance fields, metadata queries, raw collection handles, and standard Node stream events. (`bucket.js` L17-L23, L66-L119, L135-L213)

| Safe inspection point                                      | What it tells you                             |
| ---------------------------------------------------------- | --------------------------------------------- |
| `bucket.bucketName`                                        | Which bucket prefix is active                 |
| `bucket.chunkSize`                                         | Effective fixed chunk size                    |
| `bucket.filesCollection.collectionName`                    | Metadata collection name                      |
| `bucket.chunksCollection.collectionName`                   | Chunk collection name                         |
| `await bucket.find(...).project(...).limit(...).toArray()` | Metadata state without downloading file bytes |
| `db.collection(\`${bucket.bucketName}.files`)`             | Raw metadata escape hatch                     |
| `db.collection(\`${bucket.bucketName}.chunks`)`            | Raw chunk escape hatch                        |
| upload stream `"finish"` / `"error"`                       | Upload completion or failure                  |
| download stream `"error"` / `"end"`                        | Download failure or completion                |

#### **2.2 Troubleshooting matrix**

| Symptom                                                                   | Likely cause                                                               | How to confirm                                                                           | Fix                                                                                                 |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `FileNotFound: <id>` when downloading by id                               | No metadata document exists for that `_id`                                 | `await bucket.find({ _id: id }).limit(1).next()`                                         | Use the correct id, re-upload, or switch to filename lookup if that is your primary identifier      |
| `FileNotFound: <filename>` when downloading by name                       | No metadata row matched the filename/revision pair                         | `await bucket.find({ filename }).sort({ uploadDate: -1 }).toArray()`                     | Use the correct filename, pass the intended `revision`, or rename the file first                    |
| Upload appears to start but later fails                                   | Chunk insert or metadata insert rejected                                   | Use `pipeline(...)` or attach `"error"` to the upload stream                             | Treat upload as complete only after stream completion; do not assume a created stream means success |
| Upload finished but later download by name cannot find the file           | Metadata insert failed or upload error was ignored                         | Query `bucket.find({ filename }).limit(5).sort({ uploadDate: -1 })`                      | Handle upload errors rigorously and verify metadata existence after critical uploads                |
| `File metadata insert failed`                                             | `filesCollection.insertOne(fileDoc)` returned `acknowledged: false`        | Catch the upload stream error and inspect the message                                    | Treat as a failed upload; re-upload or inspect the underlying driver/server response                |
| `delete(id)` throws `FileNotFound: <id>` but orphan chunks still exist    | Metadata document is already missing, so delete stops before chunk cleanup | Compare raw `files` and `chunks` collections for the same id                             | Use a maintenance cleanup path on `chunksCollection.deleteMany({ files_id: id })`                   |
| `drop()` resolved but bucket collections still exist                      | Drop errors are intentionally swallowed                                    | `const names = (await db.collections()).map(c => c.collectionName)`                      | Verify explicitly after `drop()`; fix permissions or collection state at the raw driver level       |
| Large metadata listing is slow or memory-heavy                            | `toArray()` is materializing too much data                                 | Compare `toArray()` usage with a limited or async-iterated cursor                        | Use `project(...)`, `limit(...)`, pagination, or async iteration                                    |
| Filename-based revision selection returns an unexpected version           | Revision semantics were misread, or many same-name revisions exist         | Inspect `filename`, `uploadDate`, and `_id` ordering through `find(...)`                 | Use explicit `revision`, or store/use `_id` values for deterministic retrieval                      |
| Operations fail with `Client must be connected before running operations` | Bucket is being used before `client.connect()` or after `client.close()`   | Check client lifecycle around the failing call                                           | Connect first, close last                                                                           |
| Session-backed metadata reads behave unexpectedly                         | ⚠️ Session plumbing needs verification in adjacent driver code             | Test `bucket.find(..., { session })` in your environment; inspect command flow if needed | Treat bucket-level session use as experimental until validated                                      |

##### **Why the session row is flagged**

`FindCursor` does forward `options` into `executeCommand(...)`, but `ClientSession.id` is already stored as `{ id: UUID }`, and `executeCommand()` wraps it again as `{ id: session.id }`. That produces an `lsid` shape that deserves verification before it is relied on in production. (`cursor.js` L176-L181, L353-L360; `session.js` L20-L23; `mongo_client.js` L137-L155)

#### **2.3 Practical debug patterns**

##### **Inspect recent metadata only**

```js picker
const recent = await bucket
  .find({})
  .project({ filename: 1, uploadDate: 1, length: 1, metadata: 1 })
  .sort({ uploadDate: -1 })
  .limit(10)
  .toArray();
```

##### **Verify the bucket names you are really using**

```js picker
console.log(bucket.bucketName);
console.log(bucket.filesCollection.collectionName);
console.log(bucket.chunksCollection.collectionName);
```

##### **Verify bucket teardown explicitly**

```js picker
await bucket.drop();

const names = (await db.collections()).map((c) => c.collectionName);
console.log(names.includes(`${bucket.bucketName}.files`));
console.log(names.includes(`${bucket.bucketName}.chunks`));
```

> **Warning**
> Do not treat `await bucket.drop()` by itself as proof of success. The method suppresses all drop rejections. (`bucket.js` L256-L258)

---

### **3. Security & Operational Safety Notes**

#### **3.1 What this module does not do for you**

`GridFSBucket` stores bytes and metadata. It does **not** add schema validation, filename sanitization, metadata redaction, quota enforcement, content-type checks, rollback safety, or encryption logic in this file. The code inserts what it is given. (`bucket.js` L57-L64, L100-L107, L223-L259)

#### **3.2 Security/safety table**

| Concern                        | What the code does                                                                         | Practical guidance                                                          |                                     |                                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------- |
| Credentials in connection URLs | `MongoClient.connect()` parses username/password from the URI                              | Redact connection URLs in logs and error output (`mongo_client.js` L40-L54) |                                     |                                                                                             |
| Metadata secrecy               | Upload stores `options.metadata                                                            |                                                                             | null` verbatim in the file document | Do not put secrets in `metadata` unless you intend them to live in MongoDB and be queryable |
| Untrusted filters              | `bucket.find(filter, options)` forwards the filter directly to `filesCollection.find(...)` | Do not expose raw filter objects from user input without validation         |                                     |                                                                                             |
| Destructive operations         | `delete()` and `drop()` are immediate, write-issuing methods                               | Protect these calls behind explicit application authorization               |                                     |                                                                                             |
| Partial upload cleanup         | Already-written chunks are not rolled back if a later upload step fails                    | Add operational cleanup for failed uploads if partial data matters          |                                     |                                                                                             |
| Filename trust                 | `filename` is stored as metadata and used for lookup                                       | Treat filename as application data, not as a trusted filesystem path        |                                     |                                                                                             |
| Collection drop certainty      | `drop()` swallows errors                                                                   | Verify explicitly after destructive cleanup workflows                       |                                     |                                                                                             |

#### **3.3 Safe application-level boundaries**

Recommended boundaries around this module:

* validate filenames before upload
* validate and constrain `metadata`
* keep raw `find(filter)` away from untrusted request payloads
* prefer caller-controlled `_id` values when lifecycle management matters
* audit all uses of `delete()` and `drop()`

> **Note**
> These are application-layer responsibilities because the bucket class intentionally stays minimal.

---

### **4. Compatibility & Runtime Assumptions**

#### **4.1 Runtime environment**

| Assumption                         | Evidence in code                                                 | Meaning                                                      |
| ---------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------ |
| Node/server runtime                | `bucket.js` imports `Readable` and `Writable` from `node:stream` | Browser-only runtimes are not a target                       |
| Buffer-based binary handling       | Upload and download logic use `Buffer` and BSON `Binary`         | File bytes are handled in Node binary terms                  |
| RawMongo client/driver integration | Constructor expects a `Db`-like object with `.collection()`      | Bucket is not a standalone storage client                    |
| ESM-style imports                  | Source files use `import` / `export` syntax                      | Use an environment that supports the project’s module format |

(`bucket.js` L5-L8, L17-L23, L53-L54; `db.js` L42-L44; `index.js` L17-L18, L64-L65)

#### **4.2 Connectivity and lifecycle assumptions**

`GridFSBucket` construction does not validate connectivity. It only binds collection handles through `db.collection(...)`, and `Db.collection(...)` itself only returns a `Collection` object. Actual connectivity errors appear later when collection operations hit `MongoClient.executeCommand(...)`. (`bucket.js` L17-L23; `db.js` L42-L44; `mongo_client.js` L128-L161)

That means all of the following are possible:

* create a bucket before any upload/download happens
* accidentally use a bucket after `client.close()`
* accidentally use a bucket before `client.connect()`

The failure point is the first real command, not the constructor.

#### **4.3 Pooling and concurrency assumptions**

Connection reuse belongs to the client, not the bucket. `MongoClient.connect()` configures a `ConnectionPool` using URI/client options such as `minPoolSize` and `maxPoolSize`, and `close()` closes the pool. (`mongo_client.js` L52-L68, L115-L119)

#### **4.4 Integration note on `mongodb+srv:`**

> **⚠️ Needs verification / integration caveat**
> The adjacent client code checks `parsed.protocol === 'mongodb+srv:'` only to enable TLS. No SRV lookup implementation is visible in the supplied client source. Treat `mongodb+srv:` compatibility as unproven until you validate it in your environment. (`mongo_client.js` L40-L68)

#### **4.5 Session support boundary**

`GridFSBucket` itself does not expose session parameters on:

* uploads
* downloads
* `delete()`
* `rename()`
* `drop()`

Only `find(filter, options)` can carry raw cursor options through the driver cursor path. Even there, session behavior should be treated as **⚠️ Needs verification** because of the adjacent `lsid` wrapping issue described earlier. (`bucket.js` L36-L38, L47-L120, L131-L213, L223-L259; `cursor.js` L176-L181, L353-L360; `session.js` L20-L23; `mongo_client.js` L137-L155)

---

### **5. FAQ**

#### **1. Does `GridFSBucket` create indexes automatically?**

No. The constructor only stores the database handle, computes `bucketName` and `chunkSize`, and binds `filesCollection` and `chunksCollection` through `db.collection(...)`. There is no `createIndex()` call in this file. (`bucket.js` L17-L23)

#### **2. Can I get the generated `_id` from `openUploadStream()`?**

Not from this file. `openUploadStream()` generates a new `ObjectId()` and immediately delegates to `openUploadStreamWithId(...)`, but it does not attach that id to the returned stream. Use `openUploadStreamWithId(...)` when you need the id. (`bucket.js` L36-L38)

#### **3. Can I override chunk size for one upload only?**

No. `chunkSize` is read from the bucket instance (`this.chunkSize`). Upload `options` are only used here for `metadata`. (`bucket.js` L19-L20, L47-L49, L100-L107)

#### **4. What is stored in the metadata document?**

This file writes:

* `_id`
* `length`
* `chunkSize`
* `uploadDate`
* `filename`
* `metadata`

exactly as shown in `final(...)`. (`bucket.js` L99-L107)

#### **5. Does `delete(id)` remove both metadata and chunks?**

Yes, but in a fixed order: metadata first, chunks second. If the metadata row does not exist, it throws `FileNotFound: <id>` and stops before chunk cleanup. (`bucket.js` L223-L229)

#### **6. Does `rename(id, newName)` change the file id or upload date?**

No. It updates only `{ $set: { filename: newName } }` on the metadata document. (`bucket.js` L236-L240)

#### **7. Does `openDownloadStreamByName()` return the latest revision by default?**

Yes. It uses `options.revision ?? -1`, and negative revisions are sorted newest-first. (`bucket.js` L180-L182)

#### **8. Is download-by-name fully deterministic when many revisions share the same filename?**

Mostly, but with an important caveat: the selection sort is only on `uploadDate`. This file does not add a secondary tie-break sort such as `_id`. If two same-name uploads share the same effective timestamp ordering, deterministic tie behavior is not strengthened here. (`bucket.js` L184-L188)

#### **9. Does `find()` download file bytes?**

No. It only delegates to `filesCollection.find(filter, options)` and returns a raw metadata cursor. (`bucket.js` L249-L250)

#### **10. Does `drop()` guarantee the bucket is gone?**

No. It attempts to drop the two collections, but it suppresses each rejection with `.catch(() => {})`. (`bucket.js` L256-L258)

#### **11. Can I use `GridFSBucket` before connecting the client?**

You can construct the bucket object because construction only binds collection handles, but real operations later will fail when the driver tries to execute commands without a connected pool. (`bucket.js` L17-L23; `mongo_client.js` L128-L129)

#### **12. Should I rely on sessions with `bucket.find(..., { session })`?**

Not without validation. The cursor path forwards `options`, but the adjacent session plumbing needs verification because of the `lsid` wrapping shape. Treat this path as experimental until tested in your deployment. (`cursor.js` L176-L181, L353-L360; `session.js` L20-L23; `mongo_client.js` L137-L155)

---

### **6. Reference Appendix**

#### **6.1 Public export summary**

| Export         | Type  | Purpose                                                  | Stable?                                              |
| -------------- | ----- | -------------------------------------------------------- | ---------------------------------------------------- |
| `GridFSBucket` | Class | Stream-oriented file storage helper over two collections | ⚠️ Public export; no explicit stability policy shown |

`GridFSBucket` is re-exported from the package entrypoint. (`index.js` L64-L65)

#### **6.2 Public member summary**

| Member                                          | Kind         | Returns         | Main effect                              |
| ----------------------------------------------- | ------------ | --------------- | ---------------------------------------- |
| `constructor(db, options)`                      | Constructor  | `GridFSBucket`  | Binds bucket collections                 |
| `openUploadStream(filename, options)`           | Method       | `Writable`      | Starts generated-id upload               |
| `openUploadStreamWithId(id, filename, options)` | Method       | `Writable`      | Starts caller-id upload                  |
| `openDownloadStream(id)`                        | Method       | `Readable`      | Downloads by `_id`                       |
| `openDownloadStreamByName(filename, options)`   | Method       | `Readable`      | Downloads by filename revision           |
| `delete(id)`                                    | Async method | `Promise<void>` | Deletes metadata then chunks             |
| `rename(id, newName)`                           | Async method | `Promise<void>` | Updates filename                         |
| `find(filter, options)`                         | Method       | `FindCursor`    | Queries metadata                         |
| `drop()`                                        | Async method | `Promise<void>` | Attempts to drop both bucket collections |

#### **6.3 Observed document shapes**

##### **File metadata document**

| Field        | Type in code                     | Source                                               |
| ------------ | -------------------------------- | ---------------------------------------------------- |
| `_id`        | Caller id / generated `ObjectId` | Upload finalization                                  |
| `length`     | `number`                         | Total bytes seen                                     |
| `chunkSize`  | `number`                         | Bucket instance chunk size                           |
| `uploadDate` | `Date`                           | `new Date()` at finalization                         |
| `filename`   | `string`                         | Upload argument                                      |
| `metadata`   | `any` or `null`                  | <code>options.metadata &#124;&#124; null</code>      |
(`bucket.js` L99-L107)

##### **Chunk document**

| Field      | Type in code  | Source                 |
| ---------- | ------------- | ---------------------- |
| `files_id` | file id       | upload chunk save      |
| `n`        | number        | zero-based chunk index |
| `data`     | BSON `Binary` | wrapped chunk bytes    |

(`bucket.js` L57-L64)

#### **6.4 Exact visible error strings**

| Error string                                         | Where it comes from                                                                                      |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `File metadata insert failed`                        | upload finalization when metadata insert returns unacknowledged                                          |
| `FileNotFound: <id>`                                 | download-by-id missing metadata, or `delete(id)` missing metadata, or `rename(id, ...)` missing metadata |
| `FileNotFound: <filename>`                           | download-by-name missing selected revision                                                               |
| `Client must be connected before running operations` | adjacent client command execution without an active pool                                                 |
| `Cursor is closed`                                   | adjacent cursor `rewind()` on a closed cursor                                                            |

(`bucket.js` L110-L112, L143-L144, L194-L195, L225-L226, L238-L239; `mongo_client.js` L128-L129; `cursor.js` L249-L256)

#### **6.5 Important integration points**

| Integration point                         | Why it matters                                                       |
| ----------------------------------------- | -------------------------------------------------------------------- |
| `Db.collection(name)`                     | Bucket construction depends on it for `files` and `chunks` handles   |
| `Collection.insertOne()`                  | Used for every stored chunk and the final metadata document          |
| `Collection.findOne()` / `find()`         | Used for existence checks, revision selection, and metadata browsing |
| `Collection.updateOne()`                  | Used by `rename()`                                                   |
| `Collection.deleteOne()` / `deleteMany()` | Used by `delete()`                                                   |
| `Collection.drop()`                       | Used by `drop()`                                                     |
| `FindCursor`                              | Returned directly by `bucket.find(...)`                              |
| `MongoClient.close()`                     | Closes the pool used by all bucket operations                        |

(`db.js` L42-L44; `collection.js` L41-L49, L91-L127, L185-L225, L235-L288, L551-L553; `cursor.js` L296-L361; `mongo_client.js` L115-L119)

#### **6.6 Stable API vs important internals**

| Category                     | Items                                                                                                                                                                                   |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public API                   | constructor, upload/download methods, `delete`, `rename`, `find`, `drop`                                                                                                                |
| Important internal machinery | `internalBuffer`, `saveChunk`, `chunkIndex`, temporary filename-selection cursor, lazy chunk cursor setup                                                                               |
| Not part of the stable API   | exact buffering strategy, internal cursor variable names, lack of custom destroy hook for chunk cursors, visible `filesCollection`/`chunksCollection` handles as compatibility promises |

---

### **7. Closing Summary**

`GridFSBucket` is deliberately small and direct:

* it chunks uploads into `<bucket>.chunks`
* stores metadata in `<bucket>.files`
* downloads by id or filename revision
* exposes a raw metadata cursor for discovery
* keeps destructive actions thin and explicit
* leaves indexing, validation, policy, and most advanced operational concerns to the surrounding application and driver layers

That makes it easy to reason about, but it also means production safety depends on how you wrap it: lifecycle control, input validation, index strategy, cleanup policy, and destructive-operation protections all live outside the bucket class itself.

This completes the planned documentation set for `GridFSBucket`.
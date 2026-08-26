# **RawMongo — GridFSBucket (`src/rawmongo/gridfs/bucket.js`) Documentation**

## **CHAPTER 16 — GridFS Compatibility Boundaries & Driver-Parity Notes**

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter explains what `GridFSBucket` **does** and **does not** prove about GridFS compatibility from the supplied source. The class uses familiar GridFS collection names and document concepts, but it should be documented as RawMongo’s own implementation rather than assumed to match every behavior of another MongoDB driver’s GridFS bucket.

The practical rule is:

> **Treat `GridFSBucket` as a small RawMongo storage helper with GridFS-style layout, not as a complete clone of another driver’s GridFS API.**

---

# **1. Confirmed GridFS-Style Behaviors**

The source confirms several core GridFS-style design choices.

## **1.1 Two-collection bucket layout**

Each bucket maps to two collections:

```text
<bucketName>.files
<bucketName>.chunks
```

The default bucket name is:

```text
fs
```

So the default physical collections are:

```text
fs.files
fs.chunks
```

## **1.2 File metadata document**

Each completed upload inserts one file metadata document with this shape:

```js
{
  _id,
  length,
  chunkSize,
  uploadDate,
  filename,
  metadata
}
```

## **1.3 Chunk document**

Each stored chunk is inserted with this shape:

```js
{
  files_id,
  n,
  data: new Binary(data)
}
```

## **1.4 Ordered chunk reconstruction**

Downloads read chunk documents with:

```js
.find({ files_id: id }).sort({ n: 1 })
```

That means reconstruction depends on the `files_id` relationship and ascending `n` values.

## **1.5 Filename revisions**

Filename-based download supports revision selection by sorting matching file metadata rows on `uploadDate` and applying `skip(...)` plus `limit(1)`.

| Revision | Meaning in this implementation  |
| -------: | ------------------------------- |
|      `0` | oldest matching filename        |
|      `1` | second-oldest matching filename |
|     `-1` | latest matching filename        |
|     `-2` | second-latest matching filename |

> **✅ Confirmed**
> These behaviors are directly implemented in `bucket.js`.

---

# **2. What “GridFS-Compatible” Means for This Module**

For this module, compatibility should be stated narrowly.

## **2.1 Safe compatibility statement**

A safe statement is:

> `GridFSBucket` stores files using GridFS-style `.files` and `.chunks` collections, fixed-size chunking, file metadata documents, chunk documents linked by `files_id`, and ordered chunk reconstruction by `n`.

That is accurate to the code.

## **2.2 Unsafe compatibility statement**

Avoid saying:

> `GridFSBucket` fully implements every MongoDB GridFS bucket behavior.

The supplied source does not prove that.

## **2.3 Why the distinction matters**

Some users may expect features from other GridFS implementations, such as automatic index creation, upload abort semantics, range downloads, stream id properties, or session-aware operations. Those features are not shown in this file.

> **Warning**
> Do not document behaviors from external GridFS APIs unless they are present in this RawMongo source.

---

# **3. API-Parity Boundary Table**

This table shows where `GridFSBucket` matches common GridFS-style concepts and where the provided source intentionally stays smaller.

| Capability                           | Present in RawMongo `GridFSBucket`? | Notes                                                        |   |             |
| ------------------------------------ | ----------------------------------: | ------------------------------------------------------------ | - | ----------- |
| Bucket name option                   |                               ✅ Yes | `options.bucketName                                          |   | "fs"`       |
| Chunk size option                    |                               ✅ Yes | `options.chunkSize                                           |   | 255 * 1024` |
| Upload by generated id               |                               ✅ Yes | `openUploadStream(filename, options)`                        |   |             |
| Upload by caller-supplied id         |                               ✅ Yes | `openUploadStreamWithId(id, filename, options)`              |   |             |
| Download by id                       |                               ✅ Yes | `openDownloadStream(id)`                                     |   |             |
| Download by filename revision        |                               ✅ Yes | `openDownloadStreamByName(filename, options)`                |   |             |
| Delete by id                         |                               ✅ Yes | `delete(id)`                                                 |   |             |
| Rename by id                         |                               ✅ Yes | `rename(id, newName)`                                        |   |             |
| Metadata query cursor                |                               ✅ Yes | `find(filter, options)`                                      |   |             |
| Drop bucket collections              |                               ✅ Yes | `drop()`                                                     |   |             |
| Automatic index creation             |                                ❌ No | No index creation appears in constructor or methods          |   |             |
| Upload abort helper                  |                                ❌ No | No `abort()` or cleanup API is implemented                   |   |             |
| Session option on uploads            |                                ❌ No | Upload methods do not accept or forward session options      |   |             |
| Session option on downloads          |                                ❌ No | Download methods do not accept or forward session options    |   |             |
| Session option on delete/rename/drop |                                ❌ No | These methods expose no options object                       |   |             |
| Range downloads                      |                                ❌ No | No start/end byte options are implemented                    |   |             |
| Exposed generated upload id          |                                ❌ No | Generated id is not attached to returned stream in this file |   |             |
| Content type option                  |                                ❌ No | Only `options.metadata` is read                              |   |             |
| Aliases option                       |                                ❌ No | No aliases field is written                                  |   |             |
| Automatic MD5/checksum               |                                ❌ No | No checksum calculation is implemented                       |   |             |
| Built-in progress events             |                                ❌ No | Only standard Node stream behavior exists                    |   |             |
| Transaction wrapper                  |                                ❌ No | No transaction helper exists in this class                   |   |             |

---

# **4. Upload API Compatibility Notes**

## **4.1 `openUploadStream(filename, options = {})`**

This method supports the familiar generated-id upload shape, but its implementation is minimal:

```js
return this.openUploadStreamWithId(new ObjectId(), filename, options);
```

## **4.2 Important difference: generated id is not exposed**

The generated `_id` is internal to the method call. The returned `Writable` is not decorated with an id property by this file.

### **Practical consequence**

If application code needs to store the file id in another document, use:

```js
const id = new ObjectId();

await pipeline(
  source,
  bucket.openUploadStreamWithId(id, filename, options)
);
```

## **4.3 Upload options are narrow**

The upload implementation reads only:

```js
options.metadata
```

and stores it as:

```js
metadata: options.metadata || null
```

The following are not read by the source:

* `chunkSize`
* `contentType`
* `aliases`
* `disableMD5`
* `session`
* `writeConcern`

> **Warning**
> Passing extra upload options does not make them functional unless the source reads and forwards them.

---

# **5. Download API Compatibility Notes**

## **5.1 `openDownloadStream(id)`**

The method downloads by file `_id`, but it has no byte-range options and no options object.

```js
bucket.openDownloadStream(id)
```

### **Confirmed behavior**

* verifies metadata exists first
* opens a chunk cursor sorted by `n`
* pushes `chunkDoc.data.buffer`
* emits `FileNotFound: <id>` on the returned stream when metadata is missing

## **5.2 `openDownloadStreamByName(filename, options = {})`**

The method supports revision selection:

```js
bucket.openDownloadStreamByName(filename, { revision: -2 })
```

### **Confirmed behavior**

* default revision is `-1`
* negative revisions count from newest
* non-negative revisions count from oldest
* selected file is resolved through metadata first
* chunk streaming then proceeds by selected `_id`

## **5.3 Missing features**

The source does not implement:

* byte-range download
* start/end options
* custom read preference options on download
* session forwarding on download
* metadata return alongside streamed bytes

> **Note**
> If you need metadata, query it separately through `bucket.find(...)` or `bucket.filesCollection`.

---

# **6. Metadata Compatibility Notes**

## **6.1 Stored metadata field is flexible**

`metadata` is stored directly from `options.metadata || null`.

That means:

| Input             | Stored metadata   |
| ----------------- | ----------------- |
| omitted           | `null`            |
| `null`            | `null`            |
| `false`           | `null`            |
| `0`               | `null`            |
| `""`              | `null`            |
| `{}`              | `{}`              |
| truthy object     | same object value |
| truthy non-object | same truthy value |

## **6.2 No built-in metadata schema**

The bucket does not validate metadata shape. It does not require:

* object metadata
* `contentType`
* ownership fields
* size limits
* redaction rules

Those rules belong to the application layer.

## **6.3 Querying metadata**

The supported metadata query path is:

```js
bucket.find(filter, options)
```

This returns the raw metadata cursor from the `.files` collection.

> **Tip**
> Use `metadata` for application-controlled file attributes, but validate it before upload if your application depends on a schema.

---

# **7. Index Compatibility Notes**

## **7.1 No automatic indexes**

The bucket constructor does not create indexes.

That means this code:

```js
const bucket = new GridFSBucket(db, { bucketName: "uploads" });
```

does not guarantee indexes exist on:

```text
uploads.files
uploads.chunks
```

## **7.2 Recommended explicit index bootstrap**

Based on the actual query shapes in the bucket source, these indexes are natural starting points:

```js
await db.collection("uploads.chunks").createIndex({ files_id: 1, n: 1 });
await db.collection("uploads.files").createIndex({ filename: 1, uploadDate: -1 });
```

## **7.3 Why these indexes fit the code**

| Query shape                                                            | Matching index purpose             |
| ---------------------------------------------------------------------- | ---------------------------------- |
| `chunks.find({ files_id }).sort({ n: 1 })`                             | efficient ordered chunk streaming  |
| `files.find({ filename }).sort({ uploadDate: ±1 }).skip(...).limit(1)` | efficient filename revision lookup |

> **🧪 Inferred optimization**
> These indexes are inferred from source query patterns. They are not created automatically by the bucket.

---

# **8. Error Compatibility Notes**

The source creates a small set of visible error messages.

## **8.1 Exact bucket-level error strings**

| Error                         | Source path                                                |
| ----------------------------- | ---------------------------------------------------------- |
| `File metadata insert failed` | upload finalization when metadata insert is unacknowledged |
| `FileNotFound: <id>`          | missing metadata for id download, delete, or rename        |
| `FileNotFound: <filename>`    | missing metadata for filename/revision download            |

## **8.2 Stream vs promise errors**

| API              | Error delivery                                              |
| ---------------- | ----------------------------------------------------------- |
| Upload streams   | writable callback → stream error / rejected `pipeline(...)` |
| Download streams | emitted stream error / rejected `pipeline(...)`             |
| `delete(...)`    | rejected promise                                            |
| `rename(...)`    | rejected promise                                            |
| `find(...)`      | cursor operation error                                      |
| `drop()`         | drop errors swallowed                                       |

## **8.3 Compatibility guidance**

Do not assume all errors are synchronous. In particular:

```js
const stream = bucket.openDownloadStream(id);
```

does not prove the file exists. The missing-file error appears only when the stream is read.

---

# **9. Cleanup and Abort Compatibility Notes**

## **9.1 No upload abort helper**

The upload stream does not implement a bucket-specific abort routine.

If upload fails after chunks were already inserted, the source does not clean them up.

## **9.2 No rollback on metadata insert failure**

The upload order is:

```text
chunk inserts
  ↓
metadata insert
```

If metadata insert fails, chunk rows may remain.

## **9.3 `delete(id)` is not orphan cleanup**

`delete(id)` first deletes metadata. If no metadata row exists, it throws and does not delete chunks.

That means orphan cleanup must use raw chunk collection access:

```js
await bucket.chunksCollection.deleteMany({ files_id: id });
```

## **9.4 `drop()` is best-effort**

`drop()` attempts both collection drops and suppresses errors.

```js
await bucket.drop();
```

should be treated as:

```text
drop attempted
```

not:

```text
drop verified
```

> **Warning**
> Verify collection absence separately after destructive cleanup workflows.

---

# **10. Session and Transaction Compatibility Notes**

## **10.1 Bucket methods do not expose session options**

The following signatures have no session parameter:

```js
bucket.openUploadStream(filename, options)
bucket.openUploadStreamWithId(id, filename, options)
bucket.openDownloadStream(id)
bucket.openDownloadStreamByName(filename, options)
bucket.delete(id)
bucket.rename(id, newName)
bucket.drop()
```

## **10.2 `find(...)` is the exception boundary**

`find(filter, options)` forwards `options` to the underlying cursor path.

That means:

```js
bucket.find(filter, { session })
```

is the only bucket-level method shape that can carry a session-like option through the public bucket API.

## **10.3 Practical guidance**

| Need                                  | Guidance                                                                                |
| ------------------------------------- | --------------------------------------------------------------------------------------- |
| Session-aware metadata query          | Use `bucket.find(filter, { session })`, then verify session behavior in your deployment |
| Session-aware upload                  | Not exposed by this bucket API                                                          |
| Transactional upload/delete lifecycle | Not provided by this class                                                              |
| Strict rollback guarantees            | Implement outside this bucket or use lower-level operations deliberately                |

> **Warning**
> Do not document uploads or deletes as transaction-aware through `GridFSBucket`; the source does not expose that capability.

---

# **11. Stream Compatibility Notes**

## **11.1 Standard Node streams**

Uploads return `Writable`.

Downloads return `Readable`.

That is the stable stream contract.

## **11.2 No custom stream metadata**

The returned streams are not shown to include bucket-specific properties such as:

* `id`
* `filename`
* `length`
* `chunkSize`
* `metadata`

## **11.3 Recommended consumption pattern**

Use `pipeline(...)`:

```js
await pipeline(
  source,
  bucket.openUploadStreamWithId(id, filename, options)
);
```

and:

```js
await pipeline(
  bucket.openDownloadStream(id),
  destination
);
```

This handles standard stream error propagation cleanly.

---

# **12. Portability Guidance for Users Coming from Other Drivers**

Users familiar with other MongoDB drivers may expect a larger GridFS API. The safest migration guidance is to map only behaviors that RawMongo actually implements.

## **12.1 Safe migrations**

| Existing expectation                              | RawMongo equivalent                                |
| ------------------------------------------------- | -------------------------------------------------- |
| Upload with known id                              | `openUploadStreamWithId(id, filename, options)`    |
| Upload with generated id and no need to retain it | `openUploadStream(filename, options)`              |
| Download by id                                    | `openDownloadStream(id)`                           |
| Download latest by filename                       | `openDownloadStreamByName(filename)`               |
| Download older filename revision                  | `openDownloadStreamByName(filename, { revision })` |
| Rename by id                                      | `rename(id, newName)`                              |
| Delete by id                                      | `delete(id)`                                       |
| Query stored files                                | `find(filter, options)`                            |

## **12.2 Expectations that need rewriting**

| Expected feature                          | RawMongo adaptation                                                   |
| ----------------------------------------- | --------------------------------------------------------------------- |
| generated upload id available from stream | create id yourself and call `openUploadStreamWithId(...)`             |
| automatic indexes                         | create indexes explicitly during bootstrap                            |
| upload abort cleanup                      | add application-level cleanup for partial chunks                      |
| byte-range downloads                      | implement outside this class or use lower-level chunk reads carefully |
| session-aware upload/delete               | use lower-level operations if required                                |
| content type first-class option           | store it under `metadata.contentType` yourself                        |
| aliases first-class option                | store aliases under `metadata` yourself if desired                    |
| verified bucket drop                      | call `drop()`, then verify with `db.collections()`                    |

---

# **13. Documentation Language Rules**

When documenting this module elsewhere, use precise language.

## **13.1 Recommended wording**

Use:

> “RawMongo `GridFSBucket` stores files in GridFS-style `.files` and `.chunks` collections.”

Use:

> “The class provides upload/download streams and basic file metadata management.”

Use:

> “Indexing, validation, rollback cleanup, and application policy are external responsibilities.”

## **13.2 Avoid this wording**

Avoid:

> “Fully compatible with every GridFSBucket API.”

Avoid:

> “Automatically manages GridFS indexes.”

Avoid:

> “Transactional file upload.”

Avoid:

> “Upload abort cleans up partial chunks.”

Avoid:

> “Drop confirms bucket deletion.”

These claims are not proven by the supplied source.

---

# **14. Compatibility Checklist**

Before claiming compatibility in release notes, verify each item.

| Checklist item                                                                               | Confirmed by source? |
| -------------------------------------------------------------------------------------------- | -------------------: |
| Uses `<bucket>.files` and `<bucket>.chunks`                                                  |                    ✅ |
| Stores file metadata with `_id`, `length`, `chunkSize`, `uploadDate`, `filename`, `metadata` |                    ✅ |
| Stores chunks with `files_id`, `n`, `Binary(data)`                                           |                    ✅ |
| Uploads through `Writable` streams                                                           |                    ✅ |
| Downloads through `Readable` streams                                                         |                    ✅ |
| Supports filename revision selection                                                         |                    ✅ |
| Supports delete and rename by id                                                             |                    ✅ |
| Supports metadata queries through cursor                                                     |                    ✅ |
| Creates indexes automatically                                                                |                    ❌ |
| Supports upload abort cleanup                                                                |                    ❌ |
| Supports byte-range download                                                                 |                    ❌ |
| Exposes generated id from convenience upload stream                                          |                    ❌ |
| Surfaces session options on upload/delete/download                                           |                    ❌ |
| Verifies drop success                                                                        |                    ❌ |

---

# **15. Summary**

`GridFSBucket` implements a clear and useful subset of GridFS-style storage:

* two collections per bucket
* chunked binary storage
* file metadata records
* upload and download streams
* filename revisions
* metadata querying
* rename, delete, and drop helpers

It does **not** prove full API parity with external GridFS implementations. Its missing features are not bugs in the documentation; they are boundaries of the source:

* no automatic indexes
* no abort cleanup
* no range downloads
* no first-class content type or aliases fields
* no generated-id exposure from `openUploadStream(...)`
* no session-aware upload/delete/download signatures
* no verified drop result

The safest production documentation is therefore precise:

> **RawMongo `GridFSBucket` is a GridFS-style file storage helper with a small, explicit API and application-managed operational policy.**

Reply: “Begin Chapter 17” to continue.

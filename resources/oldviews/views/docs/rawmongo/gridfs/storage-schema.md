---
title: Storage Schema
description: CHAPTER 20 — Storage Schema, Query Catalogue & Indexing Playbook
section: rawmongo-gridfs
docPath: 1.x/rawmongo/gridfs/storage-schema
category: Storage Schema
chapter: 1
sourceFile: src/rawmongo/gridfs/bucket.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
This chapter documents the exact storage schema that `GridFSBucket` writes, the query shapes it issues, and the safe indexing strategy that follows from those query shapes. It is intended for teams that need to inspect bucket data directly, build migrations, create indexes, write repair tools, or verify that raw collection operations remain compatible with the bucket API.

> **✅ Confirmed**
> `GridFSBucket` stores one logical file across two collections: `<bucketName>.files` for metadata and `<bucketName>.chunks` for binary chunk documents.

---

### **1. Physical Storage Layout**

#### **1.1 Collection naming formula**

```text picker
<bucketName>.files
<bucketName>.chunks
```

The default `bucketName` is:

```text picker
fs
```

Therefore, the default physical collections are:

```text picker
fs.files
fs.chunks
```

#### **1.2 Constructor-derived layout**

```js picker
this.filesCollection = this.db.collection(`${this.bucketName}.files`);
this.chunksCollection = this.db.collection(`${this.bucketName}.chunks`);
```

#### **1.3 Example mapping**

| Constructor call                                  | Metadata collection | Chunk collection |
| ------------------------------------------------- | ------------------- | ---------------- |
| `new GridFSBucket(db)`                            | `fs.files`          | `fs.chunks`      |
| `new GridFSBucket(db, { bucketName: "uploads" })` | `uploads.files`     | `uploads.chunks` |
| `new GridFSBucket(db, { bucketName: "avatars" })` | `avatars.files`     | `avatars.chunks` |

> **Warning**
> The collection handles are created during construction. Changing `bucket.bucketName` afterward does not retarget existing handles.

---

### **2. File Metadata Schema**

Each successful upload inserts one document into `<bucketName>.files`.

#### **2.1 Exact document shape written by the source**

```js picker
{
  _id: id,
  length: totalLength,
  chunkSize: chunkSize,
  uploadDate: new Date(),
  filename: filename,
  metadata: options.metadata || null
}
```

#### **2.2 Field reference**

| Field        | Written by          | Type intended by code            | Meaning                              | Used later by bucket?           |
| ------------ | ------------------- | -------------------------------- | ------------------------------------ | ------------------------------- |
| `_id`        | Upload finalization | `ObjectId` or caller-supplied id | File identity                        | Yes                             |
| `length`     | Upload finalization | `number`                         | Total incoming byte length           | Not during download             |
| `chunkSize`  | Upload finalization | `number`                         | Bucket chunk size used for this file | Not during download             |
| `uploadDate` | Upload finalization | `Date`                           | Completion-time timestamp            | Yes, for filename revisions     |
| `filename`   | Upload argument     | intended `string`                | Logical file name                    | Yes, for name lookup and rename |
| `metadata`   | Upload options      | any truthy value or `null`       | Application metadata                 | Only through metadata queries   |

#### **2.3 Field ownership**

| Field        |     Bucket-owned? |       Application should write directly? | Notes                                  |
| ------------ | ----------------: | ---------------------------------------: | -------------------------------------- |
| `_id`        |               Yes | Only through controlled migration/repair | Must match chunk `files_id`            |
| `length`     |               Yes |                                       No | Should match sum of chunk byte lengths |
| `chunkSize`  |               Yes |                                       No | Describes upload-time chunking         |
| `uploadDate` |               Yes |                                       No | Drives revision ordering               |
| `filename`   |            Shared |                     Prefer `rename(...)` | Bucket reads and updates it            |
| `metadata`   | Application-owned |              Yes, through upload options | Validate before storing                |

> **Tip**
> Treat `metadata` as the safe application extension point. Avoid inventing new top-level fields unless your application owns the full schema and migration story.

---

### **3. Chunk Document Schema**

Each flushed chunk inserts one document into `<bucketName>.chunks`.

#### **3.1 Exact document shape written by the source**

```js picker
{
  files_id: id,
  n: chunkIndex++,
  data: new Binary(data)
}
```

#### **3.2 Field reference**

| Field      | Written by          | Type intended by code    | Meaning                     | Used later by bucket? |
| ---------- | ------------------- | ------------------------ | --------------------------- | --------------------- |
| `files_id` | Upload chunk writer | same value as file `_id` | Parent file identity        | Yes                   |
| `n`        | Upload chunk writer | `number`                 | Zero-based chunk sequence   | Yes                   |
| `data`     | Upload chunk writer | BSON `Binary`            | Stored bytes for this chunk | Yes                   |

#### **3.3 Relationship to metadata**

```text picker
<bucket>.chunks.files_id === <bucket>.files._id
```

This is the core relationship that makes download possible.

```text picker
files document
  _id: A
    ↓
chunk documents
  files_id: A, n: 0
  files_id: A, n: 1
  files_id: A, n: 2
```

#### **3.4 Chunk ordering rule**

Chunks are downloaded with:

```js picker
.find({ files_id: id }).sort({ n: 1 })
```

So the `n` field is not decorative. It is the reconstruction order.

> **Warning**
> If raw maintenance scripts rewrite chunk `n` values incorrectly, downloads can return bytes in the wrong order.

---

### **4. Document Lifecycle by Operation**

#### **4.1 Upload lifecycle**

```text picker
openUploadStreamWithId(id, filename, options)
  ↓
Writable receives bytes
  ↓
full chunks inserted into <bucket>.chunks
  ↓
final partial chunk inserted, if any
  ↓
metadata document inserted into <bucket>.files
```

#### **4.2 Upload write order**

| Step | Collection        | Document kind               |
| ---: | ----------------- | --------------------------- |
|    1 | `<bucket>.chunks` | first full chunk            |
|    2 | `<bucket>.chunks` | later full chunks           |
|    3 | `<bucket>.chunks` | final partial chunk, if any |
|    4 | `<bucket>.files`  | file metadata               |

#### **4.3 Download lifecycle**

```text picker
openDownloadStream(id)
  ↓
find metadata by _id
  ↓
if missing, emit FileNotFound
  ↓
find chunks by files_id
  ↓
sort chunks by n ascending
  ↓
push chunkDoc.data.buffer
```

#### **4.4 Filename download lifecycle**

```text picker
openDownloadStreamByName(filename, { revision })
  ↓
find matching metadata by filename
  ↓
sort by uploadDate
  ↓
skip to requested revision
  ↓
select one metadata document
  ↓
stream chunks by selected _id
```

#### **4.5 Delete lifecycle**

```text picker
delete(id)
  ↓
delete metadata from <bucket>.files
  ↓
if no metadata matched, throw FileNotFound
  ↓
delete chunks from <bucket>.chunks
```

#### **4.6 Rename lifecycle**

```text picker
rename(id, newName)
  ↓
update <bucket>.files where _id = id
  ↓
$set: { filename: newName }
```

#### **4.7 Drop lifecycle**

```text picker
drop()
  ↓
attempt drop <bucket>.files
  ↓
suppress any error
  ↓
attempt drop <bucket>.chunks
  ↓
suppress any error
```

---

### **5. Query Catalogue**

This section lists the exact bucket-level query shapes.

#### **5.1 Metadata lookup by id**

Used by:

```js picker
openDownloadStream(id)
```

Query:

```js picker
filesCollection.findOne({ _id: id })
```

Purpose:

* verify the file exists before opening the chunk cursor

Result used:

* existence only

Fields ignored:

* `length`
* `chunkSize`
* `filename`
* `metadata`

---

#### **5.2 Chunk streaming by id**

Used by:

```js picker
openDownloadStream(id)
openDownloadStreamByName(filename, options)
```

Query:

```js picker
chunksCollection.find({ files_id: id }).sort({ n: 1 })
```

Purpose:

* reconstruct stored bytes in chunk order

Result fields used:

| Field         | Used for                        |
| ------------- | ------------------------------- |
| `data.buffer` | pushed into the readable stream |

Fields not used directly by stream output:

| Field      | Notes                        |
| ---------- | ---------------------------- |
| `_id`      | not read by bucket           |
| `files_id` | already constrained by query |
| `n`        | used by sort, not pushed     |

---

#### **5.3 Filename revision selection**

Used by:

```js picker
openDownloadStreamByName(filename, options)
```

Query shape:

```js picker
filesCollection
  .find({ filename: filename })
  .sort({ uploadDate: sortOrder })
  .skip(skip)
  .limit(1)
```

Computed values:

```js picker
const revision = options.revision ?? -1;
const sortOrder = revision < 0 ? -1 : 1;
const skip = revision < 0 ? Math.abs(revision) - 1 : revision;
```

Purpose:

* select one metadata document for a given filename revision

Selected field used:

| Field | Used for           |
| ----- | ------------------ |
| `_id` | opens chunk cursor |

#### **5.4 Delete metadata query**

Used by:

```js picker
delete(id)
```

Operation:

```js picker
filesCollection.deleteOne({ _id: id })
```

Result field used:

```js picker
deletedCount
```

Behavior:

* `deletedCount === 0` throws `FileNotFound: <id>`

---

#### **5.5 Delete chunks query**

Used by:

```js picker
delete(id)
```

Operation:

```js picker
chunksCollection.deleteMany({ files_id: id })
```

Result fields used:

```text picker
none
```

Behavior:

* the method does not inspect how many chunks were removed

---

#### **5.6 Rename metadata query**

Used by:

```js picker
rename(id, newName)
```

Operation:

```js picker
filesCollection.updateOne(
  { _id: id },
  { $set: { filename: newName } }
)
```

Result field used:

```js picker
matchedCount
```

Behavior:

* `matchedCount === 0` throws `FileNotFound: <id>`
* `modifiedCount` is not inspected

---

#### **5.7 Metadata browsing query**

Used by:

```js picker
find(filter, options)
```

Operation:

```js picker
filesCollection.find(filter, options)
```

Result:

* raw metadata cursor

Behavior:

* no chunks are read
* no file bytes are returned
* no bucket-specific filters are added

---

### **6. Query-to-Index Mapping**

`GridFSBucket` does **not** create indexes. The following index recommendations are inferred from the actual query shapes above.

> **🧪 Inferred optimization**
> These indexes are not created by `bucket.js`. They are suggested because they match the bucket’s own reads.

#### **6.1 Recommended chunk index**

```js picker
await db.collection("uploads.chunks").createIndex({ files_id: 1, n: 1 });
```

##### **Why**

It matches:

```js picker
chunksCollection.find({ files_id: id }).sort({ n: 1 })
```

##### **Benefits**

| Benefit                     | Why                                  |
| --------------------------- | ------------------------------------ |
| Faster chunk lookup         | `files_id` is the equality predicate |
| Faster ordered streaming    | `n` is the sort key                  |
| Better download scalability | large files can have many chunk rows |

---

#### **6.2 Recommended filename revision index**

```js picker
await db.collection("uploads.files").createIndex({ filename: 1, uploadDate: -1 });
```

##### **Why**

It matches:

```js picker
filesCollection
  .find({ filename })
  .sort({ uploadDate: -1 })
  .skip(...)
  .limit(1)
```

##### **Benefits**

| Benefit                                    | Why                                                       |
| ------------------------------------------ | --------------------------------------------------------- |
| Faster latest-by-name downloads            | default revision uses newest-first order                  |
| Faster revision selection                  | filename filter and upload date sort are both represented |
| Better performance with repeated filenames | revision history can grow per filename                    |

#### **6.3 Optional alternate sort direction**

The source can also sort ascending for non-negative revisions:

```js picker
.sort({ uploadDate: 1 })
```

Depending on the underlying database’s index behavior, a single index may still be usable in reverse order. If your environment requires explicit directional tuning, validate with your database’s query planner.

> **⚠️ Needs verification**
> Index planner behavior is database/server-specific and is not proven by `bucket.js`.

---

#### **6.4 Application metadata indexes**

The bucket stores `metadata` but does not know its schema. If your app filters metadata, create indexes that match your actual filters.

##### **Example**

If your app commonly runs:

```js picker
bucket.find({ "metadata.ownerId": "u1" }).sort({ uploadDate: -1 })
```

a natural index is:

```js picker
await db.collection("uploads.files").createIndex({
  "metadata.ownerId": 1,
  uploadDate: -1
});
```

#### **6.5 Do not index everything**

Index only the query patterns you actually use.

| Pattern               | Candidate index                                 |
| --------------------- | ----------------------------------------------- |
| latest by filename    | `{ filename: 1, uploadDate: -1 }`               |
| chunks for download   | `{ files_id: 1, n: 1 }`                         |
| files by owner        | `{ "metadata.ownerId": 1, uploadDate: -1 }`     |
| files by content type | `{ "metadata.contentType": 1, uploadDate: -1 }` |

> **Tip**
> Keep bucket indexes in bootstrap or migration code. The bucket constructor itself is intentionally side-effect-light and does not perform index setup.

---

### **7. Schema Integrity Rules**

These are the rules that must hold for a file to be readable and consistent.

#### **7.1 Required relationship**

For every non-empty file metadata document:

```text picker
files._id must match chunks.files_id
```

#### **7.2 Required chunk order**

For a file with chunks, chunk numbers should be:

```text picker
0, 1, 2, 3, ...
```

without missing or duplicate values.

#### **7.3 Required byte length consistency**

For a file document:

```text picker
files.length === sum(chunks.data.buffer.length for that file)
```

Special case:

```text picker
length === 0
```

can validly have zero chunk documents.

#### **7.4 Required field presence**

| Document      | Required fields for bucket behavior |
| ------------- | ----------------------------------- |
| File metadata | `_id`, `filename`, `uploadDate`     |
| Chunk         | `files_id`, `n`, `data`             |

`length` and `chunkSize` are written by the bucket and important for integrity tooling, but the download path itself does not validate them.

---

### **8. Raw Write Compatibility Rules**

If you write directly to bucket collections, your documents must satisfy the same assumptions the bucket makes.

#### **8.1 Safe raw file metadata insert shape**

```js picker
await db.collection("uploads.files").insertOne({
  _id: fileId,
  length: 5,
  chunkSize: 255 * 1024,
  uploadDate: new Date(),
  filename: "manual.txt",
  metadata: null
});
```

#### **8.2 Safe raw chunk insert shape**

```js picker
await db.collection("uploads.chunks").insertOne({
  files_id: fileId,
  n: 0,
  data: new Binary(Buffer.from("hello"))
});
```

#### **8.3 Why raw writes are risky**

The bucket does not repair or validate manually inserted rows. If raw documents are malformed, bucket downloads may:

* fail
* emit wrong bytes
* emit bytes in wrong order
* miss the file entirely
* select the wrong filename revision

> **Warning**
> Raw writes should be reserved for migrations, tests, and repair tools. Normal application uploads should use the bucket stream API.

---

### **9. Raw Read Patterns**

Raw reads are useful for audits and operational checks.

#### **9.1 Inspect one file’s metadata and chunks**

```js picker
const files = db.collection("uploads.files");
const chunks = db.collection("uploads.chunks");

const fileDoc = await files.findOne({ _id: fileId });
const chunkDocs = await chunks
  .find({ files_id: fileId })
  .sort({ n: 1 })
  .toArray();

console.log({
  fileDoc,
  chunkCount: chunkDocs.length,
  chunkNumbers: chunkDocs.map((doc) => doc.n)
});
```

#### **9.2 Compute actual stored byte length**

```js picker
const actualLength = chunkDocs.reduce(
  (sum, doc) => sum + doc.data.buffer.length,
  0
);

console.log({
  storedLength: fileDoc?.length,
  actualLength
});
```

#### **9.3 List all revisions for a filename**

```js picker
const revisions = await db.collection("uploads.files")
  .find({ filename: "report.pdf" })
  .sort({ uploadDate: 1 })
  .project({
    _id: 1,
    filename: 1,
    uploadDate: 1,
    length: 1
  })
  .toArray();

console.log(revisions);
```

---

### **10. Audit Queries**

These are practical audit patterns based on the schema.

#### **10.1 Find file metadata with no chunks**

This can be valid for empty files, so filter on `length > 0`.

```js picker
const files = db.collection("uploads.files");
const chunks = db.collection("uploads.chunks");

const suspicious = [];

const cursor = files.find({ length: { $gt: 0 } }).project({
  _id: 1,
  filename: 1,
  length: 1
});

try {
  for await (const fileDoc of cursor) {
    const firstChunk = await chunks.find({ files_id: fileDoc._id }).limit(1).next();

    if (!firstChunk) {
      suspicious.push(fileDoc);
    }
  }
} finally {
  await cursor.close();
}

console.log(suspicious);
```

#### **10.2 Find orphan chunks for a known id**

```js picker
const fileDoc = await files.findOne({ _id: fileId });

if (!fileDoc) {
  const orphanChunks = await chunks.find({ files_id: fileId }).toArray();
  console.log(orphanChunks);
}
```

#### **10.3 Verify contiguous chunk numbers**

```js picker
const chunkDocs = await chunks
  .find({ files_id: fileId })
  .sort({ n: 1 })
  .toArray();

const contiguous = chunkDocs.every((doc, index) => doc.n === index);

console.log({ contiguous });
```

---

### **11. Schema Evolution Guidance**

Because the bucket reads specific fields, schema changes must be conservative.

#### **11.1 Safe additive changes**

Adding extra fields to metadata documents is generally safe if the bucket’s expected fields remain intact.

```js picker
{
  _id,
  length,
  chunkSize,
  uploadDate,
  filename,
  metadata,
  appTag: "safe-extra-field"
}
```

The bucket ignores `appTag`.

#### **11.2 Safer place for application fields**

Prefer:

```js picker
metadata: {
  appTag: "safe-extra-field"
}
```

over top-level additions, because `metadata` is the documented application-owned extension area.

#### **11.3 Unsafe changes**

| Change                                          | Why unsafe                                           |
| ----------------------------------------------- | ---------------------------------------------------- |
| Rename `_id`                                    | chunk relationship breaks                            |
| Rename `files_id`                               | download cannot find chunks                          |
| Rename `n`                                      | chunk ordering breaks                                |
| Rename `data`                                   | download cannot push bytes                           |
| Remove `uploadDate`                             | filename revision selection breaks                   |
| Change `data` away from `Binary` with `.buffer` | current download path expects `chunkDoc.data.buffer` |

> **Warning**
> Treat any change to core file/chunk field names as a data migration, not a local schema tweak.

---

### **12. Practical Index Bootstrap Function**

This helper creates the indexes most directly aligned with the bucket’s own query patterns.

```js picker
export async function ensureGridFSBucketIndexes(db, bucketName) {
  const files = db.collection(`${bucketName}.files`);
  const chunks = db.collection(`${bucketName}.chunks`);

  await chunks.createIndex({ files_id: 1, n: 1 });
  await files.createIndex({ filename: 1, uploadDate: -1 });
}
```

#### **12.1 Application-specific extension**

```js picker
export async function ensureUploadIndexes(db) {
  await ensureGridFSBucketIndexes(db, "uploads");

  await db.collection("uploads.files").createIndex({
    "metadata.ownerId": 1,
    uploadDate: -1
  });
}
```

#### **12.2 When to call it**

| Phase                 |    Appropriate? | Notes                                  |
| --------------------- | --------------: | -------------------------------------- |
| application bootstrap |             Yes | if your app owns schema/index setup    |
| migration step        |             Yes | safest for production environments     |
| every upload          |              No | too repetitive                         |
| bucket constructor    | Not implemented | do not assume it happens automatically |

---

### **13. Summary**

`GridFSBucket` uses a small, clear storage schema:

```text picker
<bucket>.files
  _id
  length
  chunkSize
  uploadDate
  filename
  metadata

<bucket>.chunks
  files_id
  n
  data
```

Its query catalogue is equally direct:

* metadata lookup by `_id`
* chunk lookup by `files_id` sorted by `n`
* filename revision lookup by `filename` sorted by `uploadDate`
* metadata delete by `_id`
* chunk delete by `files_id`
* rename through `$set: { filename }`
* metadata browsing through raw `find(...)`

That makes the recommended indexing strategy straightforward, but still external to the bucket:

```js picker
{ files_id: 1, n: 1 }
{ filename: 1, uploadDate: -1 }
```

The safest production rule is:

> **Use the bucket API for normal file writes, use raw collections for audits/indexes/repairs, and keep core schema fields unchanged unless you are performing a deliberate data migration.**

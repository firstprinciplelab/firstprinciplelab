# **RawMongo — GridFSBucket (`src/rawmongo/gridfs/bucket.js`) Documentation**

## **CHAPTER 2 — Public API Reference: Constructor, Upload Streams & Download Streams**

*(Production-Grade, Enterprise-Level Documentation)*

---

`GridFSBucket` is a public RawMongo export, created against a `Db` instance and implemented as a thin Node-stream layer over two collection handles: `<bucket>.files` and `<bucket>.chunks`. This chapter covers the constructor plus all upload and download stream APIs. Management methods (`delete`, `rename`, `find`, `drop`) are covered in Chapter 3. (`index.js` L61-L65; `bucket.js` L16-L23, L223-L259; `db.js` L37-L44)

# **1. API Surface Covered in This Chapter**

| Export         | Type  | Purpose                                                                 | Stable?                                                              |
| -------------- | ----- | ----------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `GridFSBucket` | Class | Store and retrieve file data as chunk documents plus metadata documents | ⚠️ Public export; no explicit stability policy is declared in source |

| Member                                               | Kind        | Purpose                                                     | Returns         | Notes        |
| ---------------------------------------------------- | ----------- | ----------------------------------------------------------- | --------------- | ------------ |
| `constructor(db, options = {})`                      | Constructor | Bind a bucket to one `Db` and pre-create collection handles | `GridFSBucket`  | Covered here |
| `openUploadStream(filename, options = {})`           | Method      | Upload using an internally generated `ObjectId`             | `Writable`      | Covered here |
| `openUploadStreamWithId(id, filename, options = {})` | Method      | Upload using a caller-supplied id                           | `Writable`      | Covered here |
| `openDownloadStream(id)`                             | Method      | Download by file `_id`                                      | `Readable`      | Covered here |
| `openDownloadStreamByName(filename, options = {})`   | Method      | Download by filename revision                               | `Readable`      | Covered here |
| `delete(id)`                                         | Method      | Delete metadata then chunks                                 | `Promise<void>` | Chapter 3    |
| `rename(id, newName)`                                | Method      | Change stored filename                                      | `Promise<void>` | Chapter 3    |
| `find(filter = {}, options = {})`                    | Method      | Query file metadata                                         | `FindCursor`    | Chapter 3    |
| `drop()`                                             | Method      | Drop bucket collections                                     | `Promise<void>` | Chapter 3    |

> **Note**
> None of these methods return `this`. The streaming APIs return Node stream objects, not MongoDB result documents. (`bucket.js` L36-L38, L47-L120, L131-L213)

---

# **2. Public API vs Internal Machinery**

## **2.1 Public API**

The public surface in this chapter is exactly five entry points:

* `new GridFSBucket(db, options)`
* `openUploadStream(...)`
* `openUploadStreamWithId(...)`
* `openDownloadStream(...)`
* `openDownloadStreamByName(...)` (`bucket.js` L17-L23, L36-L38, L47-L120, L131-L213)

## **2.2 Important internal machinery**

Several private implementation details explain the public behavior:

| Internal detail         | Role in runtime behavior                                 |
| ----------------------- | -------------------------------------------------------- |
| `this.filesCollection`  | Stores one metadata document per file                    |
| `this.chunksCollection` | Stores ordered chunk documents                           |
| `internalBuffer`        | Accumulates upload bytes until `chunkSize` is reached    |
| `saveChunk()`           | Wraps bytes in BSON `Binary` and inserts chunk documents |
| `chunkIndex`            | Becomes the chunk sequence field `n`                     |
| lazy `cursor` creation  | Download streams do not query until the first `read()`   |

These details are implemented directly inside the methods, not exported separately. (`bucket.js` L22-L23, L47-L64, L54-L64, L131-L160, L170-L213)

## **2.3 Not part of the stable API**

The following should be treated as implementation detail, not contract:

* the exact use of `Buffer.concat(...)`
* the use of `subarray(...)` for chunk splitting
* the exact closure variable names
* the lack of explicit chunk-cursor cleanup code on normal end
* the exact shape of the temporary filename-selection cursor lifecycle (`fileCursor.next()` then `fileCursor.close()`) (`bucket.js` L71-L84, L92-L118, L174-L213)

---

# **3. Constructor**

## **3.1 Signature**

```js
new GridFSBucket(db, options = {})
```

## **3.2 Parameters**

| Parameter | Type             | Required | Default | Meaning                                            |
| --------- | ---------------- | -------: | ------: | -------------------------------------------------- |
| `db`      | `Db`-like object |      Yes |       — | Database handle used to resolve collection handles |
| `options` | `object`         |       No |    `{}` | Bucket-level configuration                         |

### **Constructor options**

| Option       | Type     |      Default | Meaning                               | Notes                             |   |             |
| ------------ | -------- | -----------: | ------------------------------------- | --------------------------------- | - | ----------- |
| `bucketName` | `string` |       `"fs"` | Prefix for the two bucket collections | Computed with `options.bucketName |   | "fs"`       |
| `chunkSize`  | `number` | `255 * 1024` | Upload chunk size in bytes            | Computed with `options.chunkSize  |   | 255 * 1024` |

## **3.3 What the constructor does**

The constructor stores the supplied `db`, computes `bucketName` and `chunkSize`, then immediately resolves and caches two collection handles:

* `${bucketName}.files`
* `${bucketName}.chunks`

Those handles come from `db.collection(...)`, and in RawMongo `Db.collection(name)` returns a new `Collection` instance. (`bucket.js` L17-L23; `db.js` L37-L44)

## **3.4 Side effects and state changes**

| Field                   | State after construction                   |
| ----------------------- | ------------------------------------------ |
| `this.db`               | Set to the supplied `db`                   |
| `this.bucketName`       | Set to `options.bucketName` or `"fs"`      |
| `this.chunkSize`        | Set to `options.chunkSize` or `255 * 1024` |
| `this.filesCollection`  | Bound once to `${bucketName}.files`        |
| `this.chunksCollection` | Bound once to `${bucketName}.chunks`       |

Because the constructor resolves the collection handles immediately, the effective bucket binding is fixed at creation time. (`bucket.js` L17-L23)

## **3.5 Runtime environment**

This module is Node-only in the code shown here. It imports `Readable` and `Writable` from `node:stream`, uses `Buffer`, and depends on BSON `ObjectId` and `Binary`. (`bucket.js` L5-L8)

## **3.6 Validation and errors**

This file performs no explicit validation of:

* `db`
* `bucketName`
* `chunkSize`

Any constructor-time failure would come from property access or `db.collection(...)`, not from a custom validation branch in this file. (`bucket.js` L17-L23)

> **Warning**
> `bucketName` and `chunkSize` use `||`, not `??`. That means falsy values such as `""` and `0` fall back to defaults instead of being preserved. (`bucket.js` L19-L20)

## **3.7 Examples**

### **Default bucket**

```js
import { MongoClient, GridFSBucket } from "./src/rawmongo/index.js";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();

const bucket = new GridFSBucket(db);

// Uses:
//   fs.files
//   fs.chunks
```

### **Custom bucket name and chunk size**

```js
import { MongoClient, GridFSBucket } from "./src/rawmongo/index.js";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();

const bucket = new GridFSBucket(db, {
  bucketName: "uploads",
  chunkSize: 512 * 1024
});

// Uses:
//   uploads.files
//   uploads.chunks
```

---

# **4. Upload API**

## **4.1 `openUploadStream(filename, options = {})`**

### **Signature**

```js
bucket.openUploadStream(filename, options = {})
```

### **Parameters**

| Parameter  | Type     | Required | Default | Meaning                                  |
| ---------- | -------- | -------: | ------: | ---------------------------------------- |
| `filename` | `string` |      Yes |       — | Stored filename in the metadata document |
| `options`  | `object` |       No |    `{}` | Upload options                           |

### **Upload options actually read by this method family**

| Option     | Type | Default | Meaning                                            | Notes                        |   |       |
| ---------- | ---- | ------: | -------------------------------------------------- | ---------------------------- | - | ----- |
| `metadata` | any  |  `null` | Optional user metadata stored on the file document | Written as `options.metadata |   | null` |

All other upload option keys are ignored by this file. No per-upload `chunkSize` override is implemented here. (`bucket.js` L100-L107)

### **What it returns**

A Node `Writable` stream. The returned object is the upload stream itself, not a metadata document or command result. (`bucket.js` L36-L38, L66-L119)

### **What it does**

This method is the convenience upload entry point. It creates a new BSON `ObjectId` internally, then delegates to `openUploadStreamWithId(...)`. (`bucket.js` L36-L38)

> **Tip**
> Use `openUploadStreamWithId(...)` when your application needs to know the file id before or during the upload. In this file, the generated id from `openUploadStream(...)` is not attached to the returned stream. (`bucket.js` L36-L38)

### **Side effects**

Same as `openUploadStreamWithId(...)`, because this method is only a wrapper. Chunk inserts happen during writes, and the file metadata insert happens during stream finalization. (`bucket.js` L36-L38, L57-L118)

### **Errors**

Same as `openUploadStreamWithId(...)`.

### **Example — convenience upload**

```js
import { MongoClient, GridFSBucket } from "./src/rawmongo/index.js";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();
const bucket = new GridFSBucket(db);

await pipeline(
  Readable.from([Buffer.from("hello world\n")]),
  bucket.openUploadStream("hello.txt", {
    metadata: { contentType: "text/plain" }
  })
);

await client.close();
```

### **Example — evented upload**

```js
import { MongoClient, GridFSBucket } from "./src/rawmongo/index.js";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();
const bucket = new GridFSBucket(db);

const upload = bucket.openUploadStream("notes.txt");

upload.on("finish", () => {
  console.log("Upload finished");
});

upload.on("error", (err) => {
  console.error("Upload failed:", err);
});

upload.end(Buffer.from("evented upload\n"));
```

---

## **4.2 `openUploadStreamWithId(id, filename, options = {})`**

### **Signature**

```js
bucket.openUploadStreamWithId(id, filename, options = {})
```

### **Parameters**

| Parameter  | Type       | Required | Default | Meaning                                                         |
| ---------- | ---------- | -------: | ------: | --------------------------------------------------------------- |
| `id`       | `ObjectId` |      Yes |       — | `_id` used for the stored file document and all chunk documents |
| `filename` | `string`   |      Yes |       — | Stored filename in the file metadata document                   |
| `options`  | `object`   |       No |    `{}` | Upload options                                                  |

### **Return value**

A Node `Writable` stream implemented with custom `write(chunk, encoding, callback)` and `final(callback)` handlers. (`bucket.js` L66-L119)

### **Upload lifecycle**

The upload algorithm is fixed and simple:

```text
incoming stream chunk
        ↓
append to internalBuffer
        ↓
while internalBuffer.length >= chunkSize
        ↓
insert chunk document into <bucket>.chunks
        ↓
on final()
        ↓
insert final partial chunk if present
        ↓
insert one file metadata document into <bucket>.files
```

This order matters: chunk documents are written before the metadata document. (`bucket.js` L47-L118)

### **Chunk document shape**

| Field      | Value                  |
| ---------- | ---------------------- |
| `files_id` | the supplied `id`      |
| `n`        | zero-based chunk index |
| `data`     | `new Binary(data)`     |

(`bucket.js` L57-L64)

### **File metadata document shape**

| Field        | Value                                       |   |       |
| ------------ | ------------------------------------------- | - | ----- |
| `_id`        | the supplied `id`                           |   |       |
| `length`     | total bytes seen across all incoming chunks |   |       |
| `chunkSize`  | the bucket’s configured chunk size          |   |       |
| `uploadDate` | `new Date()` created in `final()`           |   |       |
| `filename`   | the supplied filename                       |   |       |
| `metadata`   | `options.metadata                           |   | null` |

(`bucket.js` L99-L107)

### **Side effects**

* inserts one chunk document for every flushed chunk
* may insert one final partial chunk
* inserts one metadata document on successful finalization
* mutates only method-local closure state (`chunkIndex`, `totalLength`, `internalBuffer`) and does not mutate the `options` object in this file (`bucket.js` L49-L64, L71-L84, L92-L118)

### **State changes**

The `GridFSBucket` instance fields themselves are not changed during upload. All upload state lives inside the returned stream closure. (`bucket.js` L47-L64, L66-L119)

### **Errors and failure behavior**

| Failure point                     | Behavior                                             |
| --------------------------------- | ---------------------------------------------------- |
| chunk insert fails                | `callback(e)` from `write(...)`                      |
| final partial chunk insert fails  | `callback(e)` from `final(...)`                      |
| metadata insert is unacknowledged | `callback(new Error("File metadata insert failed"))` |
| metadata insert throws            | `callback(e)`                                        |

(`bucket.js` L67-L89, L92-L117)

> **Warning**
> This file contains no rollback or orphan cleanup logic for partial uploads. If chunk inserts succeed and a later step fails, already-written chunks are not removed here. (`bucket.js` L57-L64, L92-L117)

### **Resource lifecycle**

No custom `destroy()`, `abort()`, or cleanup hook is implemented on the returned upload stream in this file. The upload path relies on normal Node `Writable` lifecycle semantics only. (`bucket.js` L66-L119)

### **Event semantics**

The stream is a normal Node `Writable`. On success it completes with standard writable completion semantics such as `"finish"`. On error, standard writable error propagation applies because the implementation passes errors to the writable callbacks. (`bucket.js` L66-L119)

### **Examples**

#### **Upload with a caller-supplied id**

```js
import { MongoClient, GridFSBucket, ObjectId } from "./src/rawmongo/index.js";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();
const bucket = new GridFSBucket(db);

const fileId = new ObjectId();

await pipeline(
  Readable.from([Buffer.from("manual id upload\n")]),
  bucket.openUploadStreamWithId(fileId, "manual-id.txt", {
    metadata: {
      owner: "docs",
      contentType: "text/plain"
    }
  })
);

console.log(String(fileId));
await client.close();
```

#### **Upload an empty file**

```js
import { MongoClient, GridFSBucket, ObjectId } from "./src/rawmongo/index.js";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();
const bucket = new GridFSBucket(db);

const fileId = new ObjectId();

await pipeline(
  Readable.from([]),
  bucket.openUploadStreamWithId(fileId, "empty.bin")
);

await client.close();
```

For an empty stream, `totalLength` remains `0`, no final chunk is written, and the metadata document is still inserted. (`bucket.js` L51-L52, L95-L107)

> **Note**
> Because `metadata` is stored with `options.metadata || null`, falsy values such as `false`, `0`, and `""` are normalized to `null` instead of being preserved. (`bucket.js` L106-L106)

---

# **5. Download API**

## **5.1 Module-relevant emitted events on returned streams**

`GridFSBucket` itself is not an `EventEmitter`, but it returns Node stream objects that use standard stream events. The code in this file adds or triggers these module-relevant error paths:

| Returned stream                                 | Event                        | Payload                                                  | When it fires                          | Notes                            |
| ----------------------------------------------- | ---------------------------- | -------------------------------------------------------- | -------------------------------------- | -------------------------------- |
| `Readable` from `openDownloadStream(id)`        | `error`                      | `Error("FileNotFound: <id>")`                            | Metadata lookup by `_id` finds no file | Explicit `emit("error", ...)`    |
| `Readable` from `openDownloadStreamByName(...)` | `error`                      | `Error("FileNotFound: <filename>")`                      | Filename/revision lookup finds no file | Explicit `emit("error", ...)`    |
| `Readable` from either download method          | `error`                      | original thrown error                                    | Any exception inside `read()`          | Via `this.destroy(e)`            |
| `Writable` from either upload method            | standard writable error flow | original thrown error or `"File metadata insert failed"` | Write/final callback receives an error | Standard Node writable semantics |

(`bucket.js` L66-L119, L131-L160, L174-L213)

## **5.2 `openDownloadStream(id)`**

### **Signature**

```js
bucket.openDownloadStream(id)
```

### **Parameters**

| Parameter | Type       | Required | Meaning                |
| --------- | ---------- | -------: | ---------------------- |
| `id`      | `ObjectId` |      Yes | File `_id` to download |

### **Return value**

A Node `Readable` stream. (`bucket.js` L131-L160)

### **What it does**

The returned stream performs lazy initialization. On the first `read()` call it:

1. checks `filesCollection.findOne({ _id: id })`
2. emits `Error("FileNotFound: <id>")` if no metadata exists
3. creates a chunk cursor with `find({ files_id: id }).sort({ n: 1 })`
4. reads chunk documents sequentially
5. pushes `chunkDoc.data.buffer`
6. pushes `null` when there are no more chunks (`bucket.js` L135-L160)

### **Side effects**

This method does not mutate bucket instance state. It creates method-local cursor state inside the returned `Readable`. (`bucket.js` L132-L160)

### **Errors**

| Condition                       | Behavior                            |
| ------------------------------- | ----------------------------------- |
| no metadata document for `_id`  | emits `Error("FileNotFound: <id>")` |
| any other error during `read()` | destroys the stream with that error |

(`bucket.js` L139-L157)

### **Resource lifecycle**

The chunk cursor is created lazily and kept in a closure. This file does not show an explicit `cursor.close()` call on normal completion. It simply pushes `null` when `cursor.next()` returns no document. (`bucket.js` L133-L155)

### **Example — pipeline to a file**

```js
import { MongoClient, GridFSBucket, ObjectId } from "./src/rawmongo/index.js";
import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();
const bucket = new GridFSBucket(db);

const fileId = new ObjectId("000000000000000000000001");

await pipeline(
  bucket.openDownloadStream(fileId),
  createWriteStream("./downloaded.bin")
);

await client.close();
```

### **Example — async iteration**

Because the returned object is a core Node `Readable`, it can be consumed with `for await...of` in modern Node runtimes.

```js
import { MongoClient, GridFSBucket, ObjectId } from "./src/rawmongo/index.js";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();
const bucket = new GridFSBucket(db);

const fileId = new ObjectId("000000000000000000000001");
const chunks = [];

for await (const chunk of bucket.openDownloadStream(fileId)) {
  chunks.push(chunk);
}

const fileBuffer = Buffer.concat(chunks);
console.log(fileBuffer.length);

await client.close();
```

---

## **5.3 `openDownloadStreamByName(filename, options = {})`**

### **Signature**

```js
bucket.openDownloadStreamByName(filename, options = {})
```

### **Parameters**

| Parameter  | Type     | Required | Default | Meaning                    |
| ---------- | -------- | -------: | ------: | -------------------------- |
| `filename` | `string` |      Yes |       — | Logical filename to search |
| `options`  | `object` |       No |    `{}` | Download selection options |

### **Options actually read by this method**

| Option     | Type     | Default | Meaning                                    | Notes                                  |
| ---------- | -------- | ------: | ------------------------------------------ | -------------------------------------- |
| `revision` | `number` |    `-1` | Which matching filename revision to select | Computed with `options.revision ?? -1` |

All other option keys are ignored by this file. (`bucket.js` L170-L188)

### **Revision selection semantics**

The code supports both oldest-first and newest-first selection:

| `revision` | Effective meaning           |
| ---------: | --------------------------- |
|        `0` | oldest matching file        |
|        `1` | second-oldest matching file |
|       `-1` | newest matching file        |
|       `-2` | second-newest matching file |

This is implemented with:

* `sort({ uploadDate: -1 })` for negative revisions
* `sort({ uploadDate: 1 })` for zero and positive revisions
* `skip(Math.abs(revision) - 1)` for negative revisions
* `skip(revision)` for zero and positive revisions (`bucket.js` L178-L188)

> **Note**
> This method uses `??`, not `||`, for the default revision. That means `revision: 0` is preserved correctly instead of falling back to `-1`. (`bucket.js` L180-L182)

### **What it does**

On the first `read()` call, the returned stream:

1. computes the target revision
2. opens a temporary metadata cursor on `filesCollection`
3. sorts by `uploadDate`
4. applies `skip(...)` and `limit(1)`
5. reads one matching file document
6. closes the temporary metadata cursor
7. emits `Error("FileNotFound: <filename>")` if nothing matched
8. starts a chunk cursor for the selected file `_id`
9. streams chunk buffers in `n` order (`bucket.js` L174-L213)

### **Errors**

| Condition                       | Behavior                                  |
| ------------------------------- | ----------------------------------------- |
| no matching filename/revision   | emits `Error("FileNotFound: <filename>")` |
| any other error during `read()` | destroys the stream with that error       |

(`bucket.js` L190-L209)

### **Resource lifecycle**

This method explicitly closes the temporary file-selection cursor after `next()`. The chunk cursor used for actual download is not explicitly closed in this file on normal end. (`bucket.js` L184-L191, L199-L206)

### **Example — latest revision by name**

```js
import { MongoClient, GridFSBucket } from "./src/rawmongo/index.js";
import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();
const bucket = new GridFSBucket(db);

await pipeline(
  bucket.openDownloadStreamByName("report.pdf"),
  createWriteStream("./report-latest.pdf")
);

await client.close();
```

### **Example — select a specific revision**

```js
import { MongoClient, GridFSBucket } from "./src/rawmongo/index.js";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();
const bucket = new GridFSBucket(db);

// Oldest revision
const first = bucket.openDownloadStreamByName("report.pdf", { revision: 0 });

// Second-newest revision
const previous = bucket.openDownloadStreamByName("report.pdf", { revision: -2 });

const parts = [];
for await (const chunk of previous) {
  parts.push(chunk);
}

console.log(Buffer.concat(parts).length);
await client.close();
```

---

# **6. Upload/Download Resource Ownership Notes**

These stream APIs own their own local buffering and cursor state, but they do **not** expose explicit close or abort helpers in this file.

| API                             | Owns internal state? | Explicit cleanup shown?                                              |
| ------------------------------- | -------------------- | -------------------------------------------------------------------- |
| `openUploadStream(...)`         | Yes                  | No custom cleanup logic shown                                        |
| `openUploadStreamWithId(...)`   | Yes                  | No custom cleanup logic shown                                        |
| `openDownloadStream(id)`        | Yes                  | No explicit cursor close shown                                       |
| `openDownloadStreamByName(...)` | Yes                  | Temporary filename cursor is closed; chunk cursor close is not shown |

(`bucket.js` L47-L120, L131-L213)

> **Warning**
> These methods also expose no `session` parameter in this file. If you need session-aware or transaction-aware control, you must drop to lower driver layers because this bucket API does not surface that configuration here. (`bucket.js` L17-L23, L36-L38, L47-L120, L131-L213)

---

# **7. Summary**

The constructor and stream APIs are intentionally small:

* the constructor binds one bucket to one `Db`
* uploads stream bytes into chunk documents and create metadata at finalization time
* download-by-id streams one file by `_id`
* download-by-name selects one revision by `uploadDate` and then streams its chunks

The important operational truth is that these methods return Node streams, not MongoDB result objects, and the runtime behavior is driven by local buffering, chunk inserts, lazy cursors, and standard stream error flow. (`bucket.js` L17-L23, L47-L120, L131-L213)

Reply: “Begin Chapter 3” to continue.

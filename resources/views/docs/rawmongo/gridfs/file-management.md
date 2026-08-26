---
title: File Management
description: CHAPTER 3 — File Management, Metadata Queries & Internal Behavior
section: rawmongo-gridfs
docPath: 1.x/rawmongo/gridfs/file-management
category: RawMongo Gridfs
chapter: 1
sourceFile: src/rawmongo/gridfs/bucket.js
tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---


This chapter covers the non-streaming side of `GridFSBucket`: deleting a stored file, renaming its metadata, querying file metadata through `find()`, and dropping an entire bucket. These APIs are intentionally thin. `delete()` and `rename()` use lower-level collection helpers and return `Promise<void>`, `find()` passes through a raw `FindCursor`, and `drop()` suppresses all drop errors rather than surfacing them.

### **1. Scope of This Chapter**

#### **1.1 Members covered here**

| Member                            | Kind         | Purpose                                            | Returns         | Notes                                   |
| --------------------------------- | ------------ | -------------------------------------------------- | --------------- | --------------------------------------- |
| `delete(id)`                      | Async method | Delete one file document, then its chunk documents | `Promise<void>` | Metadata-first delete                   |
| `rename(id, newName)`             | Async method | Update the stored filename for one file document   | `Promise<void>` | Metadata only; chunks untouched         |
| `find(filter = {}, options = {})` | Method       | Query `<bucket>.files` metadata                    | `FindCursor`    | Raw driver cursor pass-through          |
| `drop()`                          | Async method | Drop `<bucket>.files` and `<bucket>.chunks`        | `Promise<void>` | Best-effort; all drop errors suppressed |

#### **1.2 Normalized vs raw behavior**

| API                     | Underlying driver call(s)                                                 | User-visible result                                                                   |
| ----------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `delete(id)`            | `filesCollection.deleteOne(...)`, then `chunksCollection.deleteMany(...)` | No result object; resolves or throws                                                  |
| `rename(id, newName)`   | `filesCollection.updateOne(...)`                                          | No result object; resolves or throws                                                  |
| `find(filter, options)` | `filesCollection.find(filter, options)`                                   | Raw `FindCursor`                                                                      |
| `drop()`                | `filesCollection.drop()`, then `chunksCollection.drop()`                  | No result object; always resolves unless something throws outside the caught promises |

> **Note**
> This chapter is where the module becomes most explicit about consistency trade-offs. The methods are short, but their ordering matters.

---

### **2. Operational Model for the Management APIs**

#### **2.1 Storage impact by method**

| Method                  | `files` collection                          | `chunks` collection                     | Bucket instance state     |
| ----------------------- | ------------------------------------------- | --------------------------------------- | ------------------------- |
| `delete(id)`            | Removes one metadata document by `_id`      | Removes all chunks with `files_id = id` | No instance fields change |
| `rename(id, newName)`   | Updates `filename` on one metadata document | No change                               | No instance fields change |
| `find(filter, options)` | Reads metadata documents only               | No change                               | No instance fields change |
| `drop()`                | Attempts to drop `<bucket>.files`           | Attempts to drop `<bucket>.chunks`      | No instance fields change |

#### **2.2 Flow diagram**

```text picker
delete(id)
  ↓
filesCollection.deleteOne({ _id: id })
  ↓
if deletedCount === 0 → throw FileNotFound
  ↓
chunksCollection.deleteMany({ files_id: id })

rename(id, newName)
  ↓
filesCollection.updateOne({ _id: id }, { $set: { filename: newName } })
  ↓
if matchedCount === 0 → throw FileNotFound

find(filter, options)
  ↓
filesCollection.find(filter, options)
  ↓
return raw FindCursor over <bucket>.files

drop()
  ↓
filesCollection.drop().catch(() => {})
  ↓
chunksCollection.drop().catch(() => {})
  ↓
resolve
```

#### **2.3 What this means in practice**

The management surface is **not transactional** in this file. There is no session parameter on `delete()`, `rename()`, or `drop()`, and no cleanup rollback logic if one lower-level operation succeeds and a later one fails. The one method that exposes deeper driver control is `find()`, because it returns the raw metadata cursor rather than hiding it behind a bucket-specific wrapper.

> **Warning**
> `delete()` can leave orphaned chunk documents if the metadata delete succeeds and the chunk delete fails afterward. The reverse is also important: if the metadata is already missing, `delete()` throws immediately and does not attempt chunk cleanup.

---

### **3. `delete(id)`**

#### **3.1 Signature**

```js picker
await bucket.delete(id)
```

#### **3.2 Parameters**

| Parameter | Type       | Required | Meaning              |
| --------- | ---------- | -------: | -------------------- |
| `id`      | `ObjectId` |      Yes | File `_id` to remove |

#### **3.3 Return value**

`Promise<void>`

This method does not return the normalized delete result from either collection helper. Success is signaled only by promise resolution.

#### **3.4 Exact behavior**

`delete(id)` performs two operations in fixed order:

1. `filesCollection.deleteOne({ _id: id })`
2. If `deletedCount === 0`, throw `Error("FileNotFound: <id>")`
3. `chunksCollection.deleteMany({ files_id: id })`

That makes this a **metadata-first** delete path.

#### **3.5 Side effects**

| Side effect       | Description                                                                                                                 |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Metadata removal  | Deletes one document from `<bucket>.files` by `_id`                                                                         |
| Chunk removal     | Deletes zero or more documents from `<bucket>.chunks` by `files_id`                                                         |
| Visibility change | After the metadata delete succeeds, filename-based and id-based download lookups no longer see the file through bucket APIs |

#### **3.6 State changes**

`GridFSBucket` instance fields are unchanged. The method only changes collection contents.

#### **3.7 Throws / errors**

| Condition                          | Behavior                             |
| ---------------------------------- | ------------------------------------ |
| No metadata document matched `_id` | Throws `Error("FileNotFound: <id>")` |
| Lower-level delete helper rejects  | Error propagates                     |
| Chunk delete removes zero rows     | Method still resolves                |

> **Warning**
> The method checks `deletedCount` only on the metadata delete. It does **not** inspect the chunk delete result at all.

#### **3.8 Cleanup / resource lifecycle**

There are no streams, cursors, or custom cleanup hooks in this method. It relies entirely on the two awaited collection helpers.

#### **3.9 Runtime environment**

Same as the bucket class as a whole: server-side Node usage in a RawMongo driver context.

#### **3.10 Important consequences**

##### **Metadata-first delete window**

Because metadata is removed first, there can be a short inconsistency window:

* the file document is already gone
* some or all chunk documents may still exist
* `openDownloadStream(id)` and `openDownloadStreamByName(...)` will not find the file because they start from metadata, not raw chunks

##### **No chunk salvage on missing metadata**

If the bucket is already inconsistent and only orphaned chunks remain, `delete(id)` will throw `FileNotFound` and stop. It does not perform a fallback `deleteMany()` against chunks when the file document is absent.

#### **3.11 Examples**

##### **Delete a known file id**

```js picker
import { MongoClient, GridFSBucket, ObjectId } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();
const bucket = new GridFSBucket(db, { bucketName: "uploads" });

const fileId = new ObjectId("000000000000000000000001");

try {
  await bucket.delete(fileId);
  console.log("Deleted:", String(fileId));
} finally {
  await client.close();
}
```

##### **Handle missing-file deletion explicitly**

```js picker
import { MongoClient, GridFSBucket, ObjectId } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();
const bucket = new GridFSBucket(db, { bucketName: "uploads" });

const fileId = new ObjectId("000000000000000000000099");

try {
  await bucket.delete(fileId);
} catch (err) {
  if (err.message === `FileNotFound: ${fileId}`) {
    console.log("Nothing to delete for", String(fileId));
  } else {
    throw err;
  }
} finally {
  await client.close();
}
```

> **Tip**
> Use file `_id` values you control during upload when deletion later matters. `openUploadStreamWithId(...)` is the bucket API that makes that easiest.

---

### **4. `rename(id, newName)`**

#### **4.1 Signature**

```js picker
await bucket.rename(id, newName)
```

#### **4.2 Parameters**

| Parameter | Type       | Required | Meaning              |
| --------- | ---------- | -------: | -------------------- |
| `id`      | `ObjectId` |      Yes | File `_id` to update |
| `newName` | `string`   |      Yes | New stored filename  |

#### **4.3 Return value**

`Promise<void>`

This method does not return the normalized update result object.

#### **4.4 Exact behavior**

`rename(id, newName)` runs:

```js picker
filesCollection.updateOne(
  { _id: id },
  { $set: { filename: newName } }
)
```

If `matchedCount === 0`, it throws `Error("FileNotFound: <id>")`.

#### **4.5 Side effects**

| Side effect                | Description                                                                   |
| -------------------------- | ----------------------------------------------------------------------------- |
| Metadata update            | Changes the `filename` field on one metadata document                         |
| Name-based lookup behavior | Future `openDownloadStreamByName(newName)` calls can match this file document |
| No chunk movement          | Chunk documents stay exactly as they were                                     |

#### **4.6 State changes**

No `GridFSBucket` instance state changes.

#### **4.7 Throws / errors**

| Condition                                 | Behavior                             |
| ----------------------------------------- | ------------------------------------ |
| No file metadata document matched `_id`   | Throws `Error("FileNotFound: <id>")` |
| Lower-level update helper rejects         | Error propagates                     |
| Update matches but makes no actual change | Method still resolves                |

> **Note**
> The method checks `matchedCount`, not `modifiedCount`. Renaming a file to the same filename still counts as success as long as the document exists.

#### **4.8 Cleanup / resource lifecycle**

No streams, cursors, or extra cleanup paths are involved.

#### **4.9 Runtime environment**

Same as the bucket instance: server-side Node runtime with RawMongo collection helpers underneath.

#### **4.10 What rename does not do**

| Not done                   | Why it matters                                                 |
| -------------------------- | -------------------------------------------------------------- |
| No chunk rewrite           | Chunk ownership stays tied to `_id`, not filename              |
| No `uploadDate` update     | Revision ordering still depends on the original `uploadDate`   |
| No bulk rename by filename | The API is strictly id-based                                   |
| No bucket rename           | This changes a file document field, not the bucket collections |

#### **4.11 Examples**

##### **Rename a file and confirm the new metadata**

```js picker
import { MongoClient, GridFSBucket, ObjectId } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();
const bucket = new GridFSBucket(db, { bucketName: "uploads" });

const fileId = new ObjectId("000000000000000000000001");

try {
  await bucket.rename(fileId, "invoice-2026-final.pdf");

  const cursor = bucket.find({ _id: fileId }).limit(1);

  try {
    const fileDoc = await cursor.next();
    console.log(fileDoc.filename);
  } finally {
    await cursor.close();
  }
} finally {
  await client.close();
}
```

##### **Rename, then download by the new filename**

```js picker
import { MongoClient, GridFSBucket, ObjectId } from "#rawmongo";
import { pipeline } from "node:stream/promises";
import { createWriteStream } from "node:fs";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();
const bucket = new GridFSBucket(db, { bucketName: "uploads" });

const fileId = new ObjectId("000000000000000000000001");

try {
  await bucket.rename(fileId, "renamed-report.pdf");

  await pipeline(
    bucket.openDownloadStreamByName("renamed-report.pdf"),
    createWriteStream("./renamed-report.pdf")
  );
} finally {
  await client.close();
}
```

> **Tip**
> Download-by-id remains stable across renames because `_id` is unchanged.

---

### **5. `find(filter = {}, options = {})`**

#### **5.1 Signature**

```js picker
const cursor = bucket.find(filter = {}, options = {})
```

#### **5.2 Parameters**

| Parameter | Type     | Required | Default | Meaning                                                      |
| --------- | -------- | -------: | ------: | ------------------------------------------------------------ |
| `filter`  | `object` |       No |    `{}` | Metadata query filter for `<bucket>.files`                   |
| `options` | `object` |       No |    `{}` | Raw find/cursor options forwarded to the driver cursor layer |

#### **5.3 Return value**

A raw `FindCursor` over the bucket’s metadata collection.

This is **not** a bucket-specific wrapper. The cursor comes straight from `filesCollection.find(filter, options)`.

#### **5.4 Exact behavior**

`find()` delegates directly to the metadata collection:

```js picker
return this.filesCollection.find(filter, options);
```

That means:

* only `<bucket>.files` is queried
* chunk bytes are not read
* no metadata/chunk join is performed
* no bucket-specific defaults are added at this layer

#### **5.5 What `find()` is for**

Use `find()` when you need to inspect or query stored file metadata such as:

* `_id`
* `filename`
* `length`
* `chunkSize`
* `uploadDate`
* `metadata`

#### **5.6 What `find()` is not for**

| Task                      | Why `find()` is not enough              |
| ------------------------- | --------------------------------------- |
| Downloading file bytes    | It queries metadata only                |
| Verifying chunk integrity | It does not inspect `<bucket>.chunks`   |
| Deleting files            | It returns a cursor; it does not mutate |
| Renaming files            | Use `rename()`                          |

#### **5.7 Returned cursor surface**

Because `find()` returns the driver cursor directly, the most important API is the `FindCursor` itself.

##### **Query-shaping methods**

| Method                       | Returns | Purpose                     | Notes                        |
| ---------------------------- | ------- | --------------------------- | ---------------------------- |
| `limit(num)`                 | `this`  | Set a result limit          | Chainable                    |
| `sort(spec)`                 | `this`  | Set sort order              | Chainable                    |
| `skip(num)`                  | `this`  | Skip results                | Chainable                    |
| `project(spec)`              | `this`  | Server-side projection      | Chainable                    |
| `allowDiskUse(bool)`         | `this`  | Set `allowDiskUse`          | Chainable                    |
| `min(bounds)`                | `this`  | Set lower index bounds      | Chainable                    |
| `max(bounds)`                | `this`  | Set upper index bounds      | Chainable                    |
| `returnKey(bool = true)`     | `this`  | Return index keys only      | Chainable                    |
| `showRecordId(bool = true)`  | `this`  | Request record id exposure  | Chainable                    |
| `tailable(awaitData = true)` | `this`  | Set tailable cursor options | Chainable; mutates `options` |

##### **Shared cursor-option helpers**

| Method                 | Returns | Purpose                 | Notes                    |
| ---------------------- | ------- | ----------------------- | ------------------------ |
| `batchSize(n)`         | `this`  | Set batch size          | Chainable                |
| `maxTimeMS(ms)`        | `this`  | Set max execution time  | Chainable                |
| `comment(text)`        | `this`  | Attach a server comment | Chainable                |
| `collation(spec)`      | `this`  | Set collation           | Chainable                |
| `hint(spec)`           | `this`  | Set index hint          | Chainable                |
| `readConcern(level)`   | `this`  | Set read concern        | Accepts string or object |
| `readPref(mode, tags)` | `this`  | Set read preference     | Stores `{ mode, tags }`  |

##### **Consumption, lifecycle, and helper methods**

| Method / feature                | Returns                     | Purpose                         | Notes                                                |
| ------------------------------- | --------------------------- | ------------------------------- | ---------------------------------------------------- |
| `next()`                        | `Promise<document \| null>` | Get next document               | Lazy execution                                       |
| `hasNext()`                     | `Promise<boolean>`          | Check if more docs remain       | May trigger initialization / getMore                 |
| `toArray()`                     | `Promise<document[]>`       | Materialize all results         | Loads all docs into memory                           |
| `forEach(fn)`                   | `Promise<void>`             | Async callback iteration        | Iterates until exhaustion                            |
| `for await...of`                | Async iterator              | Stream-like consumption         | Supported                                            |
| `map(fn)`                       | `this`                      | Client-side transform           | Post-retrieval transform, not server-side projection |
| `count(applySkipLimit = false)` | `Promise<number>`           | Run a count command             | Separate command path                                |
| `size()`                        | `Promise<number>`           | Count with skip/limit applied   | Calls `count(true)`                                  |
| `close()`                       | `Promise<void>`             | Close server cursor             | Best-effort `killCursors`                            |
| `rewind()`                      | `this`                      | Reset cursor execution state    | Throws if closed                                     |
| `clone()`                       | `FindCursor`                | Copy cursor options/modifiers   | Filter reference is reused                           |
| `isExhausted()`                 | `boolean`                   | Check exhaustion                | Derived from close/batch state                       |
| `objsLeftInBatch()`             | `number`                    | Remaining docs in current batch | Diagnostic helper                                    |

> **Warning**
> ✅ Confirmed runtime quirk: the cursor base class defines both an `isClosed` boolean field and an `isClosed()` method name. The instance field shadows the method name. Treat `cursor.isClosed` as internal state, not `cursor.isClosed()` as a reliable callable API.

#### **5.8 Side effects**

`bucket.find()` itself does not mutate collections.

The returned cursor can, however, mutate its own configuration state in place through chainable methods such as:

* `batchSize(...)`
* `comment(...)`
* `collation(...)`
* `hint(...)`
* `readConcern(...)`
* `readPref(...)`
* `tailable(...)`

#### **5.9 Input mutation and reference behavior**

> **Warning**
> ✅ Confirmed: `find()` does not clone `filter` or `options` before handing them to the returned `FindCursor`.

That has two observable consequences:

1. The cursor keeps a reference to the original `filter`
2. The cursor keeps a reference to the original `options`

Because several cursor helpers write into `this.options`, reusing the same `options` object elsewhere can produce shared-state surprises.

##### **Example of shared `options` mutation**

```js picker
const options = {};
const cursor = bucket.find({}, options).batchSize(25);

console.log(options.batchSize); // 25
```

#### **5.10 Session behavior**

`find()` is the one management API in this chapter that can participate in the driver’s session path, because it forwards `options` into `FindCursor`.

##### **Confirmed behavior**

* normal cursor execution builds the `find` command from `filter`, modifiers, and `options`
* `session` is removed from the command body during `find` command construction
* the cursor execution layer passes `options` separately to `executeCommand(...)`
* `executeCommand(...)` injects session and transaction fields when `options.session` exists

##### **Practical interpretation**

For normal metadata cursor execution (`next()`, `toArray()`, async iteration), session attachment is supported through `find(..., { session })`.

> **Note**
> Auxiliary cursor helpers such as `count()` use their own code paths. When session-sensitive correctness matters, verify those helpers in your environment instead of assuming they behave exactly like the main cursor execution path.

#### **5.11 Resource lifecycle**

The cursor is lazy:

* it does not execute on `bucket.find(...)`
* it executes on first consumption (`next()`, `hasNext()`, `toArray()`, async iteration, etc.)

When you stop reading early, call `await cursor.close()` yourself.

#### **5.12 Examples**

##### **List the newest metadata documents**

```js picker
import { MongoClient, GridFSBucket } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();
const bucket = new GridFSBucket(db, { bucketName: "uploads" });

try {
  const files = await bucket
    .find({})
    .sort({ uploadDate: -1 })
    .limit(10)
    .toArray();

  console.log(files);
} finally {
  await client.close();
}
```

##### **Project only the fields you need**

```js picker
import { MongoClient, GridFSBucket } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();
const bucket = new GridFSBucket(db, { bucketName: "uploads" });

const cursor = bucket
  .find({ filename: "report.pdf" })
  .project({ filename: 1, uploadDate: 1, length: 1, metadata: 1 });

try {
  for await (const fileDoc of cursor) {
    console.log(fileDoc);
  }
} finally {
  await cursor.close();
  await client.close();
}
```

##### **Use a session for metadata reads**

```js picker
import { MongoClient, GridFSBucket } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();
const bucket = new GridFSBucket(db, { bucketName: "uploads" });

const session = client.startSession();

try {
  const recent = await bucket
    .find({ filename: "report.pdf" }, { session })
    .sort({ uploadDate: -1 })
    .limit(3)
    .toArray();

  console.log(recent);
} finally {
  session.endSession();
  await client.close();
}
```

> **Tip**
> Use `project(...)` for server-side field selection and `map(...)` only for client-side post-processing.

---

### **6. `drop()`**

#### **6.1 Signature**

```js picker
await bucket.drop()
```

#### **6.2 Return value**

`Promise<void>`

No lower-level drop result is returned.

#### **6.3 Exact behavior**

`drop()` performs two awaited operations in order:

1. `await this.filesCollection.drop().catch(() => {})`
2. `await this.chunksCollection.drop().catch(() => {})`

That means:

* `.files` is attempted first
* `.chunks` is attempted second
* each failure is swallowed individually
* the method resolves even if one or both drops reject

#### **6.4 Side effects**

| Side effect              | Description                                         |
| ------------------------ | --------------------------------------------------- |
| Bucket-wide data removal | Attempts to remove the metadata collection          |
| Bucket-wide data removal | Attempts to remove the chunk collection             |
| No granular confirmation | Success/failure of individual drops is not surfaced |

#### **6.5 State changes**

No bucket instance fields change.

#### **6.6 Throws / errors**

##### **What the code guarantees**

`drop()` intentionally suppresses promise rejections from both collection drops.

##### **What that means operationally**

As written, the method is best understood as **best-effort drop with no confirmation result**.

> **Warning**
> Because every drop rejection is swallowed, `await bucket.drop()` is **not** proof that both collections were removed.

#### **6.7 Cleanup / resource lifecycle**

No streams or cursors are created here. The only lifecycle effect is collection drop attempt order.

#### **6.8 Runtime environment**

Same as the rest of the bucket class: server-side Node / RawMongo driver environment.

#### **6.9 Examples**

##### **Drop a whole bucket**

```js picker
import { MongoClient, GridFSBucket } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();
const bucket = new GridFSBucket(db, { bucketName: "uploads" });

try {
  await bucket.drop();
  console.log("Drop attempted");
} finally {
  await client.close();
}
```

##### **Drop, then verify explicitly**

```js picker
import { MongoClient, GridFSBucket } from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();
const bucket = new GridFSBucket(db, { bucketName: "uploads" });

try {
  await bucket.drop();

  const names = (await db.collections()).map((collection) => collection.collectionName);

  console.log("files exists:", names.includes("uploads.files"));
  console.log("chunks exists:", names.includes("uploads.chunks"));
} finally {
  await client.close();
}
```

> **Tip**
> Follow `drop()` with an explicit verification step when the outcome matters in tests, migrations, or cleanup tooling.

---

### **7. Configuration & Options Deep Dive (Management / Metadata Paths)**

#### **7.1 Option support matrix**

| API                     | Options object? | Supported here                   | Notes                            |
| ----------------------- | --------------- | -------------------------------- | -------------------------------- |
| `delete(id)`            | No              | None                             | No session parameter             |
| `rename(id, newName)`   | No              | None                             | No session parameter             |
| `find(filter, options)` | Yes             | Raw pass-through to `FindCursor` | Main metadata-query escape hatch |
| `drop()`                | No              | None                             | No drop options exposed          |

#### **7.2 `find()` option model**

`find()` does not define its own bucket-specific options schema. Instead, it forwards the `options` object directly into the driver cursor layer.

##### **Useful patterns confirmed by source**

| Pattern                      | How it is expressed                                  |
| ---------------------------- | ---------------------------------------------------- |
| Session-aware find execution | `bucket.find(filter, { session })`                   |
| Batch sizing                 | `bucket.find(filter).batchSize(n)`                   |
| Max server time              | `bucket.find(filter).maxTimeMS(ms)`                  |
| Commenting queries           | `bucket.find(filter).comment("...")`                 |
| Collation                    | `bucket.find(filter).collation(spec)`                |
| Read concern                 | `bucket.find(filter).readConcern("majority")`        |
| Read preference              | `bucket.find(filter).readPref("secondary")`          |
| Projection                   | `bucket.find(filter).project({ ... })`               |
| Sort / skip / limit          | `bucket.find(filter).sort(...).skip(...).limit(...)` |

#### **7.3 Defaults and computed behavior**

| Setting                 |    Default in code | Notes                                                 |
| ----------------------- | -----------------: | ----------------------------------------------------- |
| `filter`                |               `{}` | Match all metadata docs                               |
| `options`               |               `{}` | No implicit bucket-layer defaults                     |
| `count(applySkipLimit)` |            `false` | Skip/limit ignored unless explicitly enabled          |
| `tailable(awaitData)`   | `awaitData = true` | Sets `tailable`, and also `awaitData` unless disabled |

#### **7.4 Presets**

Not applicable in this file. The source does not define environment-driven presets such as “production” or “low-memory” for these management APIs.

---

### **8. Public API vs Internal Machinery**

#### **8.1 Public API**

The stable, documented surface in this chapter is:

* `delete(id)`
* `rename(id, newName)`
* `find(filter, options)`
* `drop()`

#### **8.2 Important internal machinery**

| Internal detail                                                         | Why it matters publicly                                                                  |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `filesCollection` and `chunksCollection` are plain `Collection` handles | Explains why delete/rename/find/drop mirror collection semantics closely                 |
| `delete()` uses normalized `deleteOne()` / `deleteMany()` results       | Explains `FileNotFound` behavior and why chunk-delete counts are ignored                 |
| `rename()` uses normalized `updateOne()` result fields                  | Explains why `matchedCount` decides success                                              |
| `find()` returns the raw `FindCursor`                                   | Explains chainability, lazy execution, async iteration, and manual close behavior        |
| Cursor execution is lazy                                                | `bucket.find(...)` itself does not hit the server                                        |
| Cursor execution uses lazy BSON decode internally                       | Explains why metadata docs are materialized on retrieval rather than eagerly all at once |
| `drop()` delegates to collection drop helpers and swallows rejections   | Explains why drop has no reliable success signal                                         |

#### **8.3 Not part of the stable API**

These details are observable, but should not be treated as compatibility guarantees:

* the exact order and phrasing of inline implementation comments
* the exact catch implementation in `drop()`
* direct use of `filesCollection` / `chunksCollection` as escape hatches
* the exact cursor internals such as `lazyDocuments: true` and slab-based lazy BSON handling
* the `isClosed` field/method naming collision in the cursor implementation

> **Note**
> The constructor-created `filesCollection` and `chunksCollection` properties are visible on the instance. They are useful for debugging and low-level escape hatches, but this file does not explicitly mark them as stable public API.

---

### **9. Summary**

Chapter 3 completes the core API surface of `GridFSBucket`:

* `delete()` is a two-step, metadata-first removal path
* `rename()` changes only the stored filename field
* `find()` is the bucket’s metadata query escape hatch and returns a raw `FindCursor`
* `drop()` is best-effort bucket teardown with all drop errors suppressed

Those are small methods, but they define the module’s operational profile: explicit, minimal, and thin over the underlying driver layer, with consistency and cleanup guarantees left intentionally narrow.
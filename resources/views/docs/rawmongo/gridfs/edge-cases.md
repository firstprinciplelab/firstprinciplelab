---
title: Edge Cases
description: CHAPTER 10 — Edge Cases, Falsy/Nullish Semantics & Concurrency Hazards
section: rawmongo-gridfs
docPath: 1.x/rawmongo/gridfs/edge-cases
category: Edge Cases
chapter: 1
sourceFile: src/rawmongo/gridfs/bucket.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---


This chapter documents the exact behaviors that appear when `GridFSBucket` receives unusual inputs or is used concurrently. The public API remains small, but the implementation has a few important JavaScript-semantic edges that are easy to miss in normal usage. The most important theme is that the file uses **different normalization operators in different places**:

* `bucketName` uses `||`
* `chunkSize` uses `||`
* `metadata` uses `||`
* `revision` uses `??`

Those choices are observable and operationally significant.

---

### **1. The Four Normalization Rules That Shape Everything**

#### **1.1 Exact normalization table**

| Value being computed | Source expression        | Effect                                       |             |                                          |
| -------------------- | ------------------------ | -------------------------------------------- | ----------- | ---------------------------------------- |
| `bucketName`         | `options.bucketName      |                                              | "fs"`       | All falsy values collapse to `"fs"`      |
| `chunkSize`          | `options.chunkSize       |                                              | 255 * 1024` | All falsy values collapse to the default |
| stored `metadata`    | `options.metadata        |                                              | null`       | All falsy values collapse to `null`      |
| download `revision`  | `options.revision ?? -1` | Only `null` and `undefined` collapse to `-1` |             |                                          |

#### **1.2 Why this matters**

These operators do **not** behave the same way.

##### **`||` behavior**

`||` replaces:

* `undefined`
* `null`
* `false`
* `0`
* `""`
* `NaN`

##### **`??` behavior**

`??` replaces only:

* `undefined`
* `null`

That means `revision: 0` is preserved correctly, while `chunkSize: 0` is not.

> **✅ Confirmed**
> This is not an abstract style issue. It changes how the bucket behaves for real inputs.

---

### **2. Constructor Edge Cases**

#### **2.1 `bucketName` exact semantics**

`bucketName` is documented as a string, but the constructor does not validate type.

##### **Behavior matrix**

| Input                          | Effective `bucketName` | Resulting collection names                        |
| ------------------------------ | ---------------------- | ------------------------------------------------- |
| omitted / `undefined` / `null` | `"fs"`                 | `fs.files`, `fs.chunks`                           |
| `""`                           | `"fs"`                 | `fs.files`, `fs.chunks`                           |
| `0` / `false` / `NaN`          | `"fs"`                 | `fs.files`, `fs.chunks`                           |
| `"uploads"`                    | `"uploads"`            | `uploads.files`, `uploads.chunks`                 |
| `123`                          | `123`                  | `123.files`, `123.chunks`                         |
| `true`                         | `true`                 | `true.files`, `true.chunks`                       |
| `[]`                           | `[]`                   | `.files`, `.chunks`                               |
| `{}`                           | `{}`                   | `[object Object].files`, `[object Object].chunks` |

#### **2.2 Operational interpretation**

The constructor stores `bucketName` directly, then uses template literals when creating collection handles. That means truthy non-string values are accepted and stringified by JavaScript.

> **Warning**
> Treat `bucketName` as **must be a real string**, even though the code does not enforce that. Truthy non-string values can produce surprising collection names.

#### **2.3 `chunkSize` exact semantics**

`chunkSize` is also unvalidated.

##### **Safe cases**

| Input                          | Effective value | Meaning                                   |
| ------------------------------ | --------------: | ----------------------------------------- |
| omitted / `undefined` / `null` |    `255 * 1024` | default chunk size                        |
| `0` / `false` / `NaN`          |    `255 * 1024` | default chunk size because value is falsy |
| positive integer               |    that integer | ordinary intended behavior                |

##### **Accepted but hazardous cases**

| Input                                  | Accepted? | Current consequence                                                             |
| -------------------------------------- | --------- | ------------------------------------------------------------------------------- |
| numeric string like `"4"`              | Yes       | JavaScript coercion makes the upload logic behave as if chunk size were numeric |
| boolean `true`                         | Yes       | Coercion makes the upload logic behave like a very small chunk size             |
| non-integer positive number like `1.5` | Yes       | Coerced indexing produces unusual chunk boundaries                              |
| negative number                        | Yes       | Can make the flush loop fail to drain the buffer correctly                      |
| `[]`                                   | Yes       | Can make the upload loop non-terminating because the buffer is never reduced    |

#### **2.4 Why negative or array-like values are dangerous**

The upload path uses:

```js picker
while (internalBuffer.length >= chunkSize) {
  const chunkToWrite = internalBuffer.subarray(0, chunkSize);
  await saveChunk(chunkToWrite);
  internalBuffer = internalBuffer.subarray(chunkSize);
}
```

That loop assumes `chunkSize` is a sane positive integer. There is no guard in the method itself.

> **Warning**
> A truthy but invalid `chunkSize` can create broken or non-terminating upload behavior. The safe contract is: **positive integer only**.

#### **2.5 Recommended constructor guard**

```js picker
function assertBucketConstructionOptions(options = {}) {
  if (options.bucketName != null && typeof options.bucketName !== "string") {
    throw new Error("bucketName must be a string");
  }

  if (options.chunkSize != null) {
    if (!Number.isInteger(options.chunkSize) || options.chunkSize <= 0) {
      throw new Error("chunkSize must be a positive integer");
    }
  }
}
```

---

### **3. Upload Edge Cases**

#### **3.1 `openUploadStreamWithId(id, ...)` has one critical nullish-ID hazard**

`openUploadStreamWithId(...)` assumes the caller supplied a real id value.

The method uses that `id` in two places:

1. chunk documents use `files_id: id`
2. file metadata uses `_id: id`

That looks symmetrical, but the adjacent `Collection.insertOne()` path auto-generates `_id` when `_id` is `undefined` or `null`.

##### **Why that matters**

If you call:

```js picker
bucket.openUploadStreamWithId(undefined, "file.bin")
```

then the upload behaves like this:

| Document type     | Field written by bucket | What adjacent insert layer does  |
| ----------------- | ----------------------- | -------------------------------- |
| chunk document    | `files_id: undefined`   | leaves `files_id` as `undefined` |
| metadata document | `_id: undefined`        | auto-generates a new `_id`       |

That means the chunk rows and the file metadata row no longer point at the same identity.

> **✅ Confirmed**
> `openUploadStreamWithId(undefined, ...)` or `openUploadStreamWithId(null, ...)` can create orphaned chunks immediately.

#### **3.2 Safe rule for caller-supplied ids**

| Pattern                                           | Safe?                | Reason                                                                 |
| ------------------------------------------------- | -------------------- | ---------------------------------------------------------------------- |
| `openUploadStream(...)`                           | Yes                  | Generates a valid `ObjectId` internally                                |
| `openUploadStreamWithId(new ObjectId(), ...)`     | Yes                  | Chunk and metadata identity match                                      |
| `openUploadStreamWithId(undefined, ...)`          | No                   | Metadata `_id` is auto-generated later, but chunk `files_id` is not    |
| `openUploadStreamWithId(null, ...)`               | No                   | Same mismatch problem                                                  |
| `openUploadStreamWithId(customNonNullValue, ...)` | Technically accepted | Works only if you intentionally want that exact value as file identity |

#### **3.3 Filename semantics on upload**

Although the method documents `filename` as a string, it does not enforce that.

The upload code stores:

```js picker
filename: filename
```

exactly as given.

##### **Practical meaning**

| Input          | Stored behavior              |
| -------------- | ---------------------------- |
| `"report.pdf"` | normal intended case         |
| `123`          | stored as numeric `filename` |
| `{}`           | stored as object `filename`  |
| `null`         | stored as `null` filename    |

Name-based download later uses exact equality matching on `{ filename: filename }`, so non-string filenames can still be looked up if you pass the same value again.

> **Warning**
> The code accepts much more than the documented string contract. Your application should not.

#### **3.4 Metadata semantics on upload**

The file metadata document stores:

```js picker
metadata: options.metadata || null
```

##### **Behavior matrix**

| `options.metadata` | Stored value   |
| ------------------ | -------------- |
| omitted            | `null`         |
| `undefined`        | `null`         |
| `null`             | `null`         |
| `false`            | `null`         |
| `0`                | `null`         |
| `""`               | `null`         |
| `{}`               | `{}`           |
| `[]`               | `[]`           |
| `"text/plain"`     | `"text/plain"` |

#### **3.5 Important consequence**

This implementation does **not** require metadata to be an object. Any truthy value is stored as-is.

> **Tip**
> If your application expects metadata to be an object, validate it before calling the bucket.

#### **3.6 Empty upload semantics**

An empty upload still inserts a file metadata document, but no chunk document is written unless buffered bytes exist at finalization time.

| Case                                     | Result                                |
| ---------------------------------------- | ------------------------------------- |
| no bytes written                         | metadata only                         |
| some bytes written but below `chunkSize` | one final partial chunk plus metadata |
| many bytes written                       | multiple chunk docs plus metadata     |

---

### **4. Download Edge Cases**

#### **4.1 Missing-file behavior is stream error behavior**

Both download methods return a `Readable`. They do not throw synchronously when the file is missing.

| Method                                        | Missing target behavior                                 |
| --------------------------------------------- | ------------------------------------------------------- |
| `openDownloadStream(id)`                      | emits `Error("FileNotFound: <id>")` on the stream       |
| `openDownloadStreamByName(filename, options)` | emits `Error("FileNotFound: <filename>")` on the stream |

That means callers should use `pipeline(...)` or attach an `"error"` handler.

#### **4.2 `revision` exact semantics**

The download-by-name path uses:

```js picker
const revision = options.revision ?? -1;
```

##### **Numeric revision contract**

| Revision | Meaning                     |
| -------: | --------------------------- |
|      `0` | oldest matching file        |
|      `1` | second-oldest matching file |
|     `-1` | newest matching file        |
|     `-2` | second-newest matching file |

##### **Nullish behavior**

| Input       | Effective revision |
| ----------- | -----------------: |
| omitted     |               `-1` |
| `undefined` |               `-1` |
| `null`      |               `-1` |

##### **Accepted but unvalidated behavior**

| Input   | What the code does                          |
| ------- | ------------------------------------------- |
| `0`     | preserved correctly                         |
| `false` | preserved and used in comparison/skip logic |
| `""`    | preserved and used in comparison/skip logic |
| `NaN`   | preserved and used in comparison/skip logic |
| `"2"`   | preserved and used in comparison/skip logic |

> **Warning**
> Only numeric revision values are a safe contract. Non-numeric values are not validated before they are fed into sort/skip calculation.

#### **4.3 Tie behavior for same-name revisions**

Name-based selection sorts only by `uploadDate`.

That means:

* newest vs older behavior is defined
* an extra tie-break sort is **not** added in this file

> **⚠️ Needs discipline**
> If your system creates many same-name revisions close together and tie ordering matters, persist and use `_id` values instead of relying only on filename lookup.

---

### **5. Management Edge Cases**

#### **5.1 `delete(id)` is strict about missing metadata**

`delete(id)` does this in order:

1. delete one metadata document by `_id`
2. if no metadata row matched, throw `FileNotFound`
3. delete chunk rows by `files_id`

##### **Resulting edge case**

If orphan chunks already exist for an id whose metadata is gone, `delete(id)` does **not** clean them up. It throws first.

#### **5.2 `rename(id, newName)` does not validate `newName`**

Like upload `filename`, rename stores the new value exactly as provided inside:

```js picker
{ $set: { filename: newName } }
```

So the same non-string filename warning applies here too.

#### **5.3 `rename(id, sameName)` still succeeds**

The method checks `matchedCount`, not `modifiedCount`.

##### **Practical meaning**

| Case                                      | Result                      |
| ----------------------------------------- | --------------------------- |
| file exists, name changes                 | resolves                    |
| file exists, new name equals current name | still resolves              |
| file missing                              | throws `FileNotFound: <id>` |

#### **5.4 `drop()` hides all drop failures**

The method intentionally does this:

```js picker
await this.filesCollection.drop().catch(() => {});
await this.chunksCollection.drop().catch(() => {});
```

That means:

* bucket drop is best-effort
* the promise resolving is not proof of success
* one failed drop does not stop the second attempt

> **Warning**
> Always verify collection existence after `drop()` if cleanup correctness matters.

---

### **6. Concurrency Semantics**

#### **6.1 What is isolated per operation**

Each upload and download call creates its own closure-local state.

##### **Upload-local state**

* `chunkIndex`
* `totalLength`
* `internalBuffer`

##### **Download-local state**

* `cursor`

That means separate streams from the same bucket instance do **not** share these variables.

> **✅ Confirmed**
> The bucket object itself is not used as shared mutable stream state beyond its collection handles and fixed configuration.

#### **6.2 What is *not* coordinated**

The bucket does **not** provide:

* locking
* per-file exclusivity
* per-filename exclusivity
* upload deduplication
* delete/download coordination
* rename/download coordination

#### **6.3 Same-id concurrent upload hazard**

This is one of the most important concurrency hazards in the file.

If two uploads use the same caller-supplied id at the same time:

* both streams start `chunkIndex` at `0`
* both write chunks with the same `files_id`
* both can create overlapping `n` values
* both attempt to create a file metadata document for the same identity

Even before final metadata insertion is considered, chunk numbering is already ambiguous because the two streams are not coordinated.

> **Warning**
> Never run two `openUploadStreamWithId(...)` uploads concurrently for the same id.

#### **6.4 Same-filename concurrent upload behavior**

Two uploads with the same `filename` are allowed by the bucket logic.

That produces:

* two separate file metadata rows
* two separate chunk sets
* revision selection later based on `uploadDate`

This is the intended revision-style pattern, but keep in mind that selection order is strengthened only by `uploadDate`, not by an added secondary key.

#### **6.5 Shared bucket instance usage**

Using one `GridFSBucket` instance concurrently for different files is reasonable because stream state is per-call. The main shared state is only:

* `db`
* `bucketName`
* `chunkSize`
* `filesCollection`
* `chunksCollection`

That said, operational correctness still depends on your application not issuing conflicting workflows for the same file identity.

---

### **7. Failure Windows You Should Design Around**

#### **7.1 Upload failure windows**

| Failure point                                               | What may already be persisted                                           |
| ----------------------------------------------------------- | ----------------------------------------------------------------------- |
| during a chunk insert                                       | earlier chunk rows may already exist                                    |
| after several chunk inserts but before metadata insert      | chunk rows may exist with no file document                              |
| after final partial chunk insert but before metadata insert | all bytes may already exist in chunks, but metadata may still be absent |
| metadata insert acknowledged as false                       | bucket treats the upload as failed                                      |

#### **7.2 Delete failure window**

| Step                     | Risk                                                  |
| ------------------------ | ----------------------------------------------------- |
| metadata delete succeeds | file is already invisible to bucket lookup by id/name |
| later chunk delete fails | orphan chunks remain                                  |

#### **7.3 Drop failure window**

Because drop failures are swallowed, the risk is mainly operational invisibility rather than partial state mutation inside the bucket class.

---

### **8. Safe Guard Rails for Production Use**

#### **8.1 Minimal validation wrapper**

```js picker
function assertFilename(value) {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error("filename must be a non-empty string");
  }
}

function assertUploadId(value) {
  if (value == null) {
    throw new Error("upload id must not be null or undefined");
  }
}

function assertMetadata(value) {
  if (value != null && typeof value !== "object") {
    throw new Error("metadata must be an object or null");
  }
}

function assertRevision(value) {
  if (value != null && !Number.isInteger(value)) {
    throw new Error("revision must be an integer");
  }
}
```

#### **8.2 Safe upload wrapper**

```js picker
import { GridFSBucket, ObjectId } from "./src/rawmongo/index.js";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export class SafeBucket {
  constructor(db, options = {}) {
    assertBucketConstructionOptions(options);
    this.bucket = new GridFSBucket(db, options);
  }

  async uploadBuffer(filename, buffer, metadata = null) {
    assertFilename(filename);
    assertMetadata(metadata);

    const id = new ObjectId();

    await pipeline(
      Readable.from([buffer]),
      this.bucket.openUploadStreamWithId(id, filename, { metadata })
    );

    return id;
  }

  openDownloadByName(filename, options = {}) {
    assertFilename(filename);
    assertRevision(options.revision);
    return this.bucket.openDownloadStreamByName(filename, options);
  }
}
```

#### **8.3 Behavioral rules worth enforcing in app code**

| Rule                                                         | Why                                                 |
| ------------------------------------------------------------ | --------------------------------------------------- |
| Require positive integer `chunkSize`                         | prevents coercion hazards and non-terminating loops |
| Require string `bucketName`                                  | avoids accidental collection-name coercion          |
| Require defined upload ids for `openUploadStreamWithId(...)` | prevents chunk/metadata identity mismatch           |
| Require string filenames                                     | keeps name-based lookup sane                        |
| Require object-or-null metadata                              | avoids inconsistent metadata shapes                 |
| Require integer revisions                                    | keeps name-based selection predictable              |
| Disallow same-id concurrent uploads                          | avoids overlapping chunk sequences                  |

---

### **9. Summary**

The code is small, but its exact semantics matter:

* `bucketName`, `chunkSize`, and `metadata` use **falsy collapse**
* `revision` uses **nullish collapse**
* `openUploadStreamWithId(nullishId, ...)` is unsafe because metadata `_id` can be auto-generated while chunk `files_id` is not
* filenames and metadata are stored with almost no type enforcement
* concurrent use is safe only when operations do not target the same file identity
* `drop()` is best-effort, not self-confirming

These behaviors are all understandable once you read the source, but they are important enough that production wrappers should usually enforce them explicitly.

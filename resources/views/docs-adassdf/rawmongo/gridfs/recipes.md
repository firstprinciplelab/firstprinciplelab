---
title: Recipes 
description: CHAPTER 4 — Recipes & Real-World Usage Patterns
section: rawmongo-gridfs
docPath: 1.x/rawmongo/gridfs/recipes
category: Recipes
chapter: 1
sourceFile: src/rawmongo/gridfs/bucket.js
tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter turns the `GridFSBucket` API into practical workflows. Every recipe below is grounded in the actual source: upload through `openUploadStream(...)` or `openUploadStreamWithId(...)`, download through `openDownloadStream(...)` or `openDownloadStreamByName(...)`, metadata queries through `find(...)`, and file management through `rename(...)`, `delete(...)`, and `drop()`.

> **✅ Confirmed**
> These recipes only use APIs that exist in the provided source, plus adjacent driver APIs needed to create a client, choose a database, start a session, inspect collection names, or drop below the bucket layer intentionally.

---

### **1. Shared Setup for the Recipes**

Use this setup unless a recipe says otherwise. Put each recipe body after this block and finish with `await client.close()`.

```js picker
import { MongoClient, GridFSBucket, ObjectId } from "#rawmongo";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createWriteStream } from "node:fs";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_demo").connect();
const db = client.db();

const bucketName = "uploads";
const bucket = new GridFSBucket(db, { bucketName });
```

> **Note**
> The upload implementation buffers with `Buffer.concat(...)` and stores chunk data as BSON `Binary`, so these examples feed `Buffer` values deliberately.

---

### **2. Recipe Index**

| Recipe | What it solves                                                         |
| ------ | ---------------------------------------------------------------------- |
| 1      | Upload with a stable file id you can reuse later                       |
| 2      | Convenience upload when the id does not matter                         |
| 3      | Use different bucket instances for different chunk sizes               |
| 4      | Keep multiple revisions under one filename and always fetch the latest |
| 5      | Download an older revision by filename                                 |
| 6      | Attach metadata and list recent uploads                                |
| 7      | Page through file metadata safely                                      |
| 8      | Run metadata reads inside a client session                             |
| 9      | Rename a file without changing its `_id`                               |
| 10     | Handle missing downloads and missing deletes explicitly                |
| 11     | Drop a whole bucket and verify the result                              |
| 12     | Maintenance escape hatch: clean up orphan chunks by known id           |

---

### **3. Recipe 1 — Upload with a Stable File ID**

#### **What it does**

Stores a file under a caller-controlled `_id`.

#### **Why use it**

This is the most operationally useful upload pattern when you already know you will need to:

* rename the file later
* delete it later
* store the id in another collection
* download by id instead of by filename

#### **Recipe**

```js picker
const fileId = new ObjectId();

await pipeline(
  Readable.from([Buffer.from("hello from GridFSBucket\n")]),
  bucket.openUploadStreamWithId(fileId, "hello.txt", {
    metadata: {
      contentType: "text/plain",
      source: "docs"
    }
  })
);

console.log("Stored file id:", String(fileId));
```

#### **Why this pattern is preferred**

`openUploadStream(...)` generates an id internally, but this file does not expose that generated id on the returned stream. If your application needs the id immediately, `openUploadStreamWithId(...)` is the reliable path.

> **Tip**
> Use this recipe as the default in production code unless the id truly does not matter.

---

### **4. Recipe 2 — Convenience Upload When the ID Does Not Matter**

#### **What it does**

Uploads a file using an internally generated `ObjectId`.

#### **Why use it**

This is the shortest path when the file is fire-and-forget and no later code needs its id.

#### **Recipe**

```js picker
await pipeline(
  Readable.from([Buffer.from("temporary payload\n")]),
  bucket.openUploadStream("temp.txt", {
    metadata: { kind: "temporary" }
  })
);
```

#### **Trade-off**

This recipe is smaller, but it gives up deterministic id ownership at the call site.

> **Warning**
> In the provided implementation, the generated id is created inside `openUploadStream(...)` and not attached to the returned `Writable`.

---

### **5. Recipe 3 — Use Different Bucket Instances for Different Chunk Sizes**

#### **What it does**

Creates separate bucket instances for different workloads.

#### **Why use it**

`chunkSize` is configured on the bucket instance, not per upload call. If you want different chunking behavior, create different bucket objects.

#### **Recipe**

```js picker
const docsBucket = new GridFSBucket(db, {
  bucketName: "docs",
  chunkSize: 255 * 1024
});

const mediaBucket = new GridFSBucket(db, {
  bucketName: "media",
  chunkSize: 1024 * 1024
});

const payload = Buffer.alloc(300 * 1024);

await pipeline(
  Readable.from([payload]),
  docsBucket.openUploadStream("manual.pdf")
);

await pipeline(
  Readable.from([payload]),
  mediaBucket.openUploadStream("clip.bin")
);
```

#### **Why this works**

The constructor binds:

* `${bucketName}.files`
* `${bucketName}.chunks`

and stores one fixed `chunkSize` on the bucket instance.

#### **Practical guidance**

Use this when your storage layout needs clear separation, for example:

* `docs` for ordinary document uploads
* `media` for larger binary assets
* `avatars` for small profile images

> **✅ Confirmed**
> There is no per-upload `chunkSize` option in this file. Bucket-level configuration is the supported pattern.

---

### **6. Recipe 4 — Keep Multiple Revisions Under One Filename**

#### **What it does**

Stores multiple file documents with the same `filename` and relies on `openDownloadStreamByName(...)` to fetch the latest revision by default.

#### **Why use it**

This matches the file’s built-in revision selection logic. Name-based download defaults to `revision: -1`, which means “latest”.

#### **Recipe**

```js picker
await pipeline(
  Readable.from([Buffer.from("report version 1\n")]),
  bucket.openUploadStreamWithId(new ObjectId(), "report.txt")
);

// Make the uploadDate ordering deterministic for this example.
await new Promise((resolve) => setTimeout(resolve, 1));

await pipeline(
  Readable.from([Buffer.from("report version 2\n")]),
  bucket.openUploadStreamWithId(new ObjectId(), "report.txt")
);

await pipeline(
  bucket.openDownloadStreamByName("report.txt"),
  createWriteStream("./report-latest.txt")
);
```

#### **Why this pattern is useful**

You do not have to rename or overwrite the earlier document. Each upload creates a new metadata row and its own chunks, and the latest revision is selected by `uploadDate`.

> **Note**
> Filename-based revision selection in this file sorts only by `uploadDate`.

---

### **7. Recipe 5 — Download an Older Revision by Filename**

#### **What it does**

Downloads a non-latest revision of a file using the `revision` option.

#### **Why use it**

This is the built-in way to reach older uploads that reused the same logical filename.

#### **Recipe**

```js picker
// Oldest matching file
await pipeline(
  bucket.openDownloadStreamByName("report.txt", { revision: 0 }),
  createWriteStream("./report-original.txt")
);

// Second newest matching file
await pipeline(
  bucket.openDownloadStreamByName("report.txt", { revision: -2 }),
  createWriteStream("./report-previous.txt")
);
```

#### **Revision meanings**

| Revision | Meaning                     |
| -------: | --------------------------- |
|      `0` | Oldest matching file        |
|      `1` | Second-oldest matching file |
|     `-1` | Latest matching file        |
|     `-2` | Second-latest matching file |

> **✅ Confirmed**
> The implementation uses `options.revision ?? -1`, so `revision: 0` is preserved correctly.

---

### **8. Recipe 6 — Attach Metadata and List Recent Uploads**

#### **What it does**

Stores application metadata on upload, then queries the metadata collection through `bucket.find(...)`.

#### **Why use it**

This is the normal way to make GridFS files queryable by business attributes without touching chunk documents.

#### **Recipe**

```js picker
const avatarId = new ObjectId();

await pipeline(
  Readable.from([Buffer.from("fake image bytes")]),
  bucket.openUploadStreamWithId(avatarId, "avatar.png", {
    metadata: {
      userId: "user-123",
      purpose: "profile-image",
      contentType: "image/png"
    }
  })
);

const files = await bucket
  .find({ "metadata.userId": "user-123" })
  .sort({ uploadDate: -1 })
  .project({
    filename: 1,
    uploadDate: 1,
    length: 1,
    metadata: 1
  })
  .limit(10)
  .toArray();

console.log(files);
```

#### **Why this is important**

`find(...)` runs only against `<bucket>.files`, which is exactly where `metadata` is stored.

#### **Use cases**

* listing a user’s uploads
* filtering by file category
* showing recent uploads in an admin view
* finding files by external reference id stored in `metadata`

> **Tip**
> Use `project(...)` when you only need a small subset of metadata fields.

---

### **9. Recipe 7 — Page Through File Metadata Safely**

#### **What it does**

Uses `sort(...)`, `skip(...)`, and `limit(...)` on the metadata cursor returned by `bucket.find(...)`.

#### **Why use it**

This is the cleanest way to build file listing screens without loading the entire bucket into memory.

#### **Recipe**

```js picker
const page = 2;
const pageSize = 20;

const rows = await bucket
  .find({})
  .sort({ uploadDate: -1, _id: 1 })
  .skip((page - 1) * pageSize)
  .limit(pageSize)
  .project({
    filename: 1,
    uploadDate: 1,
    length: 1
  })
  .toArray();

console.log(rows);
```

#### **Why the sort includes `_id`**

Sorting by both `uploadDate` and `_id` gives your listing a deterministic tie-breaker, which is useful when multiple files were uploaded very close together.

#### **When to use this recipe**

* paged admin consoles
* recent uploads screens
* review queues
* metadata-only dashboards

> **Note**
> `bucket.find(...)` returns a raw `FindCursor`, so all cursor modifiers come from the driver cursor implementation rather than from a bucket-specific wrapper.

---

### **10. Recipe 8 — Run Metadata Reads Inside a Client Session**

#### **What it does**

Runs a metadata query with `session` forwarded through `bucket.find(...)`.

#### **Why use it**

This is the one bucket method in the public API that naturally exposes deeper driver query options.

#### **Recipe**

```js picker
const session = client.startSession();

try {
  const recent = await bucket
    .find({ filename: "report.txt" }, { session })
    .sort({ uploadDate: -1 })
    .limit(3)
    .toArray();

  console.log(recent);
} finally {
  session.endSession();
}
```

#### **Important boundary**

This recipe is for metadata reads only.

These bucket methods do **not** accept a session parameter in this file:

* `openUploadStream(...)`
* `openUploadStreamWithId(...)`
* `openDownloadStream(...)`
* `openDownloadStreamByName(...)`
* `delete(...)`
* `rename(...)`
* `drop()`

> **Warning**
> Do not assume session participation for upload or delete flows through the bucket API itself. The source only proves this pattern for `find(...)`.

---

### **11. Recipe 9 — Rename a File Without Changing Its `_id`**

#### **What it does**

Changes the stored `filename` while keeping the file id stable.

#### **Why use it**

This is useful when the logical name changes, but other parts of the system still refer to the file by `_id`.

#### **Recipe**

```js picker
const fileId = new ObjectId();

await pipeline(
  Readable.from([Buffer.from("draft document\n")]),
  bucket.openUploadStreamWithId(fileId, "draft.txt")
);

await bucket.rename(fileId, "final.txt");

// Download by id still works because _id did not change.
await pipeline(
  bucket.openDownloadStream(fileId),
  createWriteStream("./final-by-id.txt")
);

// Name-based download should now use the new name.
await pipeline(
  bucket.openDownloadStreamByName("final.txt"),
  createWriteStream("./final-by-name.txt")
);
```

#### **What changes and what does not**

| Field / behavior | Result    |
| ---------------- | --------- |
| `_id`            | unchanged |
| `filename`       | updated   |
| `uploadDate`     | unchanged |
| chunk documents  | unchanged |

> **✅ Confirmed**
> `rename(...)` updates only the file metadata document with `$set: { filename: newName }`.

---

### **12. Recipe 10 — Handle Missing Downloads and Missing Deletes Explicitly**

#### **What it does**

Handles the exact failure modes exposed by the bucket implementation.

#### **Why use it**

This module uses exact `Error` messages for several missing-file cases:

* `FileNotFound: <id>`
* `FileNotFound: <filename>`

#### **Recipe A — Missing filename download**

```js picker
try {
  await pipeline(
    bucket.openDownloadStreamByName("does-not-exist.txt"),
    createWriteStream("./missing.txt")
  );
} catch (err) {
  if (err.message === "FileNotFound: does-not-exist.txt") {
    console.log("No matching file revision exists");
  } else {
    throw err;
  }
}
```

#### **Recipe B — Missing id delete**

```js picker
const missingId = new ObjectId("000000000000000000000001");

try {
  await bucket.delete(missingId);
} catch (err) {
  if (err.message === `FileNotFound: ${missingId}`) {
    console.log("Nothing to delete for that id");
  } else {
    throw err;
  }
}
```

#### **Why `pipeline(...)` is used for downloads**

The download methods return `Readable` streams that emit errors. `pipeline(...)` converts that stream failure into a rejected promise, which is easier to handle cleanly.

> **Tip**
> Use exact-message checks sparingly, but they are justified here because the bucket code creates explicit error strings.

---

### **13. Recipe 11 — Drop a Whole Bucket and Verify the Result**

#### **What it does**

Calls `bucket.drop()` and then checks whether the two bucket collections still exist.

#### **Why use it**

`drop()` is intentionally best-effort in this file. It suppresses collection-drop errors, so verification matters when correctness is important.

#### **Recipe**

```js picker
await bucket.drop();

const names = (await db.collections()).map((collection) => collection.collectionName);

console.log("files exists:", names.includes(`${bucketName}.files`));
console.log("chunks exists:", names.includes(`${bucketName}.chunks`));
```

#### **When to use it**

* test teardown
* development reset scripts
* cleanup utilities
* migration helpers

> **Warning**
> `await bucket.drop()` does **not** prove both collections were removed. Verify explicitly when the outcome matters.

---

### **14. Recipe 12 — Maintenance Escape Hatch: Clean Up Orphan Chunks by Known ID**

#### **What it does**

Deletes chunk documents directly when you already know a file id is orphaned.

#### **Why use it**

The bucket’s `delete(id)` method stops immediately with `FileNotFound: <id>` if the metadata document is already missing. That means it will not clean up orphaned chunks for you in that case.

#### **Recipe**

```js picker
const orphanId = new ObjectId("000000000000000000000001");

const files = db.collection(`${bucketName}.files`);
const chunks = db.collection(`${bucketName}.chunks`);

const fileDoc = await files.findOne({ _id: orphanId });

if (!fileDoc) {
  await chunks.deleteMany({ files_id: orphanId });
  console.log("Removed orphan chunks for", String(orphanId));
} else {
  console.log("File metadata still exists; use bucket.delete(orphanId) instead");
}
```

#### **Why this is an escape hatch**

This recipe intentionally drops below `GridFSBucket` and talks to the bucket collections directly through `Db.collection(...)`.

#### **When this pattern is appropriate**

* repair scripts
* one-off maintenance
* test cleanup after intentionally broken uploads
* operational recovery tooling

> **⚠️ Needs discipline**
> This is a lower-level maintenance pattern, not the primary public workflow. Use it when the higher-level bucket API cannot express the cleanup you need.

---

### **15. Practical Pattern Summary**

#### **Recommended defaults**

| Need                                  | Preferred pattern                              |
| ------------------------------------- | ---------------------------------------------- |
| Application needs the file id         | `openUploadStreamWithId(...)`                  |
| Application does not need the id      | `openUploadStream(...)`                        |
| Latest revision by logical name       | `openDownloadStreamByName(name)`               |
| Older revision by logical name        | `openDownloadStreamByName(name, { revision })` |
| Metadata browsing                     | `bucket.find(...)`                             |
| Name change without new file contents | `rename(id, newName)`                          |
| Delete a complete file                | `delete(id)`                                   |
| Drop whole bucket in tests            | `drop()` plus explicit verification            |

#### **Patterns to avoid unless you mean them**

| Pattern                                                             | Why to avoid it casually            |
| ------------------------------------------------------------------- | ----------------------------------- |
| Relying on `openUploadStream(...)` when the id matters              | Generated id is hidden in this file |
| Assuming `drop()` guarantees removal                                | Drop errors are swallowed           |
| Assuming `delete(id)` cleans orphan chunks when metadata is missing | It throws before chunk cleanup      |
| Assuming upload options can override `chunkSize`                    | They cannot in this implementation  |

---

### **16. Summary**

`GridFSBucket` works best when you treat it as a focused storage helper:

* use caller-supplied ids when lifecycle control matters
* use repeated filenames when revision history matters
* use `find(...)` for all metadata browsing
* use `rename(...)` and `delete(...)` for ordinary management
* verify `drop()` when bucket teardown must be certain
* drop to raw collections only for exceptional repair or maintenance tasks

These patterns match the code exactly and give the module a clear operational shape without inventing any extra abstraction above what the source provides.
---
title: Behavioral Invariants
description: CHAPTER 6 — Behavioral Invariants, Verification & Long-Term Maintenance
section: rawmongo-gridfs
docPath: 1.x/rawmongo/gridfs/invariants
category: Behavioral Invariants
chapter: 1
sourceFile: src/rawmongo/gridfs/bucket.js
# tags: [rawmongo, admin, driver]
---
*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter is an implementation-level addendum for teams that need to **verify**, **test**, and **maintain** `GridFSBucket` over time. It does not introduce new API surface. Instead, it codifies the behaviors the source actually guarantees, shows how to test them from the outside, and calls out assumptions that the code does **not** guarantee. `GridFSBucket` is publicly exported from RawMongo’s main entrypoint, but it remains a small storage helper built on top of `Db.collection(...)`, `Collection`, and `FindCursor`, not a fully self-validating storage subsystem.   

### **1. Why This Chapter Exists**

Earlier chapters covered:

* what `GridFSBucket` is
* when to use it
* the full public API
* recipes
* performance and troubleshooting

What production teams usually need next is a sharper question:

##### **“What can I safely rely on, and how do I prove it in tests?”**

That is the purpose of this chapter.

---

### **2. Code-Proven Behavioral Invariants**

#### **2.1 Constructor and binding invariants**

These are true immediately after construction.

| Invariant                                                         | Status      | What it means operationally                                           |             |                                               |
| ----------------------------------------------------------------- | ----------- | --------------------------------------------------------------------- | ----------- | --------------------------------------------- |
| `bucketName` defaults to `"fs"` using `options.bucketName         |             | "fs"`                                                                 | ✅ Confirmed | Falsy values such as `""` fall back to `"fs"` |
| `chunkSize` defaults to `255 * 1024` using `options.chunkSize     |             | 255 * 1024`                                                           | ✅ Confirmed | `0` falls back to the default                 |
| `filesCollection` is bound once to `${bucketName}.files`          | ✅ Confirmed | Changing `bucket.bucketName` later does not rebind collection handles |             |                                               |
| `chunksCollection` is bound once to `${bucketName}.chunks`        | ✅ Confirmed | The bucket is effectively fixed at construction time                  |             |                                               |
| The bucket depends on a `Db`-like object with `.collection(name)` | ✅ Confirmed | The constructor itself does not validate the `db` argument            |             |                                               |

 

> **Warning**
> Treat `bucketName` and `chunkSize` as **construction-time choices**, not live settings.

#### **2.2 Upload invariants**

These are the strongest guarantees in the module.

| Invariant                                                       | Status      | What the code guarantees                                                           |             |                                          |
| --------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------- | ----------- | ---------------------------------------- |
| `openUploadStream()` is just a wrapper                          | ✅ Confirmed | It delegates to `openUploadStreamWithId(new ObjectId(), ...)`                      |             |                                          |
| Chunk documents are inserted **before** file metadata           | ✅ Confirmed | Chunk writes happen during `write(...)`; metadata is inserted only in `final(...)` |             |                                          |
| Chunk order is monotonic and zero-based                         | ✅ Confirmed | `n` comes from `chunkIndex++`                                                      |             |                                          |
| File length is the sum of incoming chunk lengths                | ✅ Confirmed | `totalLength += chunk.length` on every write                                       |             |                                          |
| Last partial data is written only during `final(...)`           | ✅ Confirmed | `internalBuffer` is flushed at stream completion                                   |             |                                          |
| Metadata stores `options.metadata                               |             | null`                                                                              | ✅ Confirmed | Falsy metadata values collapse to `null` |
| Empty uploads still create a metadata document                  | ✅ Confirmed | `length` can be `0`; no final chunk is written unless buffered bytes exist         |             |                                          |
| Upload failure after chunk writes can leave partial data behind | ✅ Confirmed | No rollback or orphan cleanup exists in this file                                  |             |                                          |

 

##### **Implication**

If you need the file id **before** upload starts, `openUploadStreamWithId(...)` is the reliable API. The convenience variant generates the id internally and does not expose it in this file. 

#### **2.3 Download invariants**

| Invariant                                                       | Status      | What the code guarantees                                                      |
| --------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------- |
| Both download methods are lazy                                  | ✅ Confirmed | They do not query until the returned `Readable` is actually read              |
| Download by id checks metadata first                            | ✅ Confirmed | Missing metadata emits `FileNotFound: <id>`                                   |
| Download by id streams chunks sorted by `{ n: 1 }`              | ✅ Confirmed | Byte order depends on stored chunk order                                      |
| Download by filename uses revision arithmetic                   | ✅ Confirmed | `revision`, `sortOrder`, and `skip` are derived from `options.revision ?? -1` |
| Download by filename closes the temporary file-selection cursor | ✅ Confirmed | `await fileCursor.close()` runs after selecting one metadata row              |
| Download methods push `chunkDoc.data.buffer`                    | ✅ Confirmed | The stream emits raw chunk buffers, not metadata documents                    |
| Missing filename revision emits `FileNotFound: <filename>`      | ✅ Confirmed | This is a stream error path, not a return value                               |

 

##### **Revision arithmetic that is safe to rely on**

| `revision` | Meaning                     |
| ---------: | --------------------------- |
|        `0` | oldest matching file        |
|        `1` | second-oldest matching file |
|       `-1` | newest matching file        |
|       `-2` | second-newest matching file |

> **Note**
> The implementation sorts only by `uploadDate`. It does **not** add a second tie-break sort such as `_id`.

#### **2.4 Management invariants**

| Invariant                                          | Status      | What the code guarantees                                   |
| -------------------------------------------------- | ----------- | ---------------------------------------------------------- |
| `delete(id)` is metadata-first                     | ✅ Confirmed | It deletes from `.files` before `.chunks`                  |
| `delete(id)` throws if the metadata row is missing | ✅ Confirmed | `FileNotFound: <id>` stops the method before chunk cleanup |
| `rename(id, newName)` updates metadata only        | ✅ Confirmed | It changes `filename` and touches no chunk rows            |
| `find(filter, options)` queries metadata only      | ✅ Confirmed | It delegates to `filesCollection.find(...)`                |
| `drop()` is best-effort and silent                 | ✅ Confirmed | Both drop rejections are swallowed with `.catch(() => {})` |

 

#### **2.5 `find()` and cursor-boundary invariants**

`find()` is where the bucket surface deliberately becomes thinner and more driver-like.

| Invariant                                                                                   | Status      | What it means                                                                |
| ------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------- |
| `find()` returns a raw `FindCursor`                                                         | ✅ Confirmed | Cursor methods come from the driver layer, not from bucket-specific wrappers |
| Cursor methods are chainable                                                                | ✅ Confirmed | `sort`, `skip`, `limit`, `project`, `batchSize`, etc. return `this`          |
| Cursor option methods mutate `this.options`                                                 | ✅ Confirmed | Shared `options` objects can be changed in place                             |
| `FindCursor.clone()` clones `options` and modifiers, but reuses the same `filter` reference | ✅ Confirmed | External mutation of the original filter can still matter                    |
| `count()` uses a separate command path                                                      | ✅ Confirmed | It builds a `count` command instead of using the normal find execution path  |
| `rewind()` throws if the cursor is already closed                                           | ✅ Confirmed | Error string is `Cursor is closed`                                           |
| There is an `isClosed` field/method name collision                                          | ✅ Confirmed | Treat `isClosed()` as unreliable; the instance field shadows the method name |

  

> **Warning**
> `bucket.find(...)` is the bucket’s clean escape hatch into lower-level cursor behavior. That is useful, but it also means bucket-level simplicity ends there.

#### **2.6 Session and transaction boundary**

| Claim                                                                                | Status                | Meaning                                                                                                              |
| ------------------------------------------------------------------------------------ | --------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Upload, download, `delete`, `rename`, and `drop` do not expose a `session` parameter | ✅ Confirmed           | Those methods cannot be made session-aware through this file alone                                                   |
| `find(filter, options)` can forward raw cursor options                               | ✅ Confirmed           | A caller can pass `{ session }` to the metadata cursor path                                                          |
| Session correctness across adjacent driver code deserves validation                  | ⚠️ Needs verification | `ClientSession.id` is already `{ id: UUID }`, while `executeCommand()` wraps it again as `lsid = { id: session.id }` |

  

> **Warning**
> Do not assume transaction-grade guarantees around bucket uploads or deletes from this API alone.

---

### **3. Minimal Verification Harness**

Use a dedicated verification bucket and inspect raw collections directly.

```js picker
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import {
  MongoClient,
  GridFSBucket,
  ObjectId,
  Binary
} from "#rawmongo";

const client = await new MongoClient("mongodb://127.0.0.1:27017/rawmongo_verify").connect();
const db = client.db();

const bucket = new GridFSBucket(db, {
  bucketName: "verify",
  chunkSize: 4
});

const files = db.collection("verify.files");
const chunks = db.collection("verify.chunks");
```

This harness uses `db.collection(...)` intentionally so tests can inspect the same storage collections that the bucket writes to. `Db.collection(name)` returns a raw `Collection` instance, which is exactly what `GridFSBucket` uses internally. 

---

### **4. Black-Box Verification Recipes**

#### **4.1 Verify chunk numbering, chunk splitting, and stored length**

##### **Scenario**

You want proof that uploads split on `bucket.chunkSize`, number chunks from `0`, and store total byte length correctly.

```js picker
const fileId = new ObjectId();

await pipeline(
  Readable.from([Buffer.from("ABCDEFGHIJ")]), // 10 bytes
  bucket.openUploadStreamWithId(fileId, "ten.bin")
);

const fileDoc = await files.findOne({ _id: fileId });
const chunkDocs = await chunks.find({ files_id: fileId }).sort({ n: 1 }).toArray();

assert.equal(fileDoc.length, 10);
assert.equal(fileDoc.chunkSize, 4);
assert.deepEqual(chunkDocs.map((doc) => doc.n), [0, 1, 2]);
assert.deepEqual(
  chunkDocs.map((doc) => doc.data.buffer.toString()),
  ["ABCD", "EFGH", "IJ"]
);
```

##### **What this proves**

* `length` equals the total incoming bytes
* full chunks are size `4`
* the final partial chunk is written only at stream finalization
* chunk order is determined by `n`

#### **4.2 Verify empty upload behavior**

##### **Scenario**

You need to know what happens when no bytes are written.

```js picker
const emptyId = new ObjectId();

await pipeline(
  Readable.from([]),
  bucket.openUploadStreamWithId(emptyId, "empty.bin")
);

const fileDoc = await files.findOne({ _id: emptyId });
const chunkDocs = await chunks.find({ files_id: emptyId }).toArray();

assert.equal(fileDoc.length, 0);
assert.equal(chunkDocs.length, 0);
```

##### **What this proves**

An empty upload still creates the metadata row, but it does not create any chunk rows.

#### **4.3 Verify metadata normalization for falsy values**

##### **Scenario**

You want to confirm what the bucket does with falsy metadata.

```js picker
const fileId = new ObjectId();

await pipeline(
  Readable.from([Buffer.from("x")]),
  bucket.openUploadStreamWithId(fileId, "meta.bin", {
    metadata: ""
  })
);

const fileDoc = await files.findOne({ _id: fileId });

assert.equal(fileDoc.metadata, null);
```

##### **What this proves**

`options.metadata || null` is the stored rule. Falsy values are not preserved.

#### **4.4 Verify filename revision selection**

##### **Scenario**

You need hard proof that latest vs older filename revisions behave as documented.

```js picker
const firstId = new ObjectId();
const secondId = new ObjectId();

await pipeline(
  Readable.from([Buffer.from("v1")]),
  bucket.openUploadStreamWithId(firstId, "report.txt")
);

// Help create distinct uploadDate ordering.
await new Promise((resolve) => setTimeout(resolve, 2));

await pipeline(
  Readable.from([Buffer.from("v2")]),
  bucket.openUploadStreamWithId(secondId, "report.txt")
);

const newest = [];
for await (const chunk of bucket.openDownloadStreamByName("report.txt")) {
  newest.push(chunk);
}

const oldest = [];
for await (const chunk of bucket.openDownloadStreamByName("report.txt", { revision: 0 })) {
  oldest.push(chunk);
}

assert.equal(Buffer.concat(newest).toString(), "v2");
assert.equal(Buffer.concat(oldest).toString(), "v1");
```

##### **What this proves**

* default revision is latest
* `revision: 0` selects the oldest matching filename
* revision behavior is driven by `uploadDate`, not overwrite-in-place semantics

#### **4.5 Verify rename invariants**

##### **Scenario**

You want to prove that rename changes only the filename, not file identity.

```js picker
const fileId = new ObjectId();

await pipeline(
  Readable.from([Buffer.from("rename-me")]),
  bucket.openUploadStreamWithId(fileId, "before.txt")
);

const before = await files.findOne({ _id: fileId });

await bucket.rename(fileId, "after.txt");

const after = await files.findOne({ _id: fileId });

assert.equal(String(after._id), String(fileId));
assert.equal(after.filename, "after.txt");
assert.equal(+after.uploadDate, +before.uploadDate);
assert.equal(after.length, before.length);
```

##### **What this proves**

Rename is metadata-only and `_id` remains stable.

#### **4.6 Verify missing-metadata delete behavior**

##### **Scenario**

You want to confirm that `delete(id)` does not clean orphan chunks when metadata is already missing.

```js picker
const orphanId = new ObjectId();

await chunks.insertOne({
  files_id: orphanId,
  n: 0,
  data: new Binary(Buffer.from("orphan"))
});

let sawMissing = false;

try {
  await bucket.delete(orphanId);
} catch (err) {
  sawMissing = err.message === `FileNotFound: ${orphanId}`;
}

const remaining = await chunks.find({ files_id: orphanId }).toArray();

assert.equal(sawMissing, true);
assert.equal(remaining.length, 1);
```

##### **What this proves**

`delete(id)` is metadata-first and stops when the file document is missing.

#### **4.7 Verify that `find()` is metadata-only and chainable**

##### **Scenario**

You want to validate the escape hatch that `find()` intentionally exposes.

```js picker
const docs = await bucket
  .find({})
  .sort({ uploadDate: -1 })
  .limit(5)
  .project({ filename: 1, length: 1, uploadDate: 1 })
  .toArray();

assert.ok(Array.isArray(docs));
```

##### **What this proves**

* `find()` returns a raw chainable cursor
* the result set is file metadata, not chunk bytes

#### **4.8 Verify explicit post-drop checks**

##### **Scenario**

You need to test bucket teardown without trusting `drop()` alone.

```js picker
await bucket.drop();

const names = (await db.collections()).map((collection) => collection.collectionName);

assert.equal(names.includes("verify.files"), false);
assert.equal(names.includes("verify.chunks"), false);
```

##### **What this proves**

The verification result comes from `db.collections()`, not from trusting `bucket.drop()` to report success. `drop()` itself swallows drop errors, so the post-check matters.  

> **Tip**
> Put these checks in CI if your team depends on predictable cleanup between tests.

---

### **5. White-Box Maintenance Checklist**

Use this when a bucket behaves oddly in staging or production.

| Check                 | How to inspect                                                                                         | Healthy expectation                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| Bucket binding        | `bucket.bucketName`, `bucket.filesCollection.collectionName`, `bucket.chunksCollection.collectionName` | Names match the intended bucket                                        |
| Missing metadata      | query `.files` by `_id`                                                                                | Every live file id should exist once                                   |
| Orphan chunks         | query `.chunks` for `files_id` values with no corresponding metadata row                               | Should be absent unless a partial upload or manual corruption occurred |
| Chunk order           | sort `.chunks` by `{ files_id: 1, n: 1 }`                                                              | `n` values should increase from `0` with no duplicates                 |
| Stored length         | compare metadata `length` against summed chunk byte lengths                                            | Should match for uploads created by this implementation                |
| Revision list         | query `.files` by `filename` sorted by `uploadDate`                                                    | Order should explain name-based revision selection                     |
| Cleanup confidence    | compare `bucket.drop()` with `db.collections()` afterward                                              | Never rely on `drop()` alone                                           |
| Metadata expectations | inspect `metadata` field values                                                                        | Falsy inputs may appear as `null`                                      |

##### **A useful raw consistency check**

```js picker
const fileId = new ObjectId("000000000000000000000001");

const fileDoc = await files.findOne({ _id: fileId });
const chunkDocs = await chunks.find({ files_id: fileId }).sort({ n: 1 }).toArray();

const byteLength = chunkDocs.reduce((sum, doc) => sum + doc.data.buffer.length, 0);

console.log({
  fileExists: !!fileDoc,
  storedLength: fileDoc?.length ?? null,
  computedLength: byteLength,
  chunkNumbers: chunkDocs.map((doc) => doc.n)
});
```

---

### **6. Assumptions the Code Does *Not* Guarantee**

These are the most important long-term maintenance boundaries.

| Assumption                                                      | Status           | Reality                                                                                                                                                    |
| --------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| “The bucket auto-creates useful indexes.”                       | ❌ Not guaranteed | No index creation exists in this file                                                                                                                      |
| “Failed uploads are rolled back.”                               | ❌ Not guaranteed | Chunk writes can succeed before metadata insert fails                                                                                                      |
| “`openUploadStream()` lets me recover the generated id.”        | ❌ Not guaranteed | The convenience method hides the generated `ObjectId`                                                                                                      |
| “Filename revision choice has a strict tie-breaker.”            | ❌ Not guaranteed | The code sorts only by `uploadDate`                                                                                                                        |
| “All bucket methods are session-aware.”                         | ❌ Not guaranteed | Only `find(filter, options)` can forward lower-level options                                                                                               |
| “`drop()` tells me whether teardown succeeded.”                 | ❌ Not guaranteed | It suppresses both drop errors                                                                                                                             |
| “The bucket validates filenames, metadata, or chunk size.”      | ❌ Not guaranteed | No validation logic exists here                                                                                                                            |
| “Download cursors have explicit custom teardown on normal end.” | ❌ Not guaranteed | The file-selection cursor is explicitly closed in name-based lookup, but there is no custom normal-end close hook for the main chunk cursor in bucket code |
| “`FindCursor.isClosed()` is a stable callable API.”             | ❌ Not guaranteed | The cursor implementation defines both a field and a method with the same name                                                                             |

  

> **Warning**
> Teams often discover these boundaries only after test failures. It is better to encode them explicitly in integration tests.

---

### **7. Recommended CI Assertions**

A small set of assertions catches most regressions around this module.

| Priority | Assertion                                                                   |
| -------- | --------------------------------------------------------------------------- |
| High     | Upload stores expected `length`, `filename`, and chunk count                |
| High     | Download by `_id` returns exactly the uploaded bytes                        |
| High     | Download by filename selects latest revision by default                     |
| High     | Rename preserves `_id`                                                      |
| High     | Delete throws `FileNotFound` when metadata is missing                       |
| Medium   | Empty upload creates metadata with zero chunks                              |
| Medium   | `drop()` is followed by explicit collection-existence checks                |
| Medium   | Metadata falsy values normalize the way your app expects                    |
| Optional | `find()` option mutation is understood and not surprising to your code      |
| Optional | Session-backed metadata reads are validated in your deployment, not assumed |

---

### **8. Summary**

`GridFSBucket` is small enough that you can verify almost all of its important behavior directly:

* the constructor fixes bucket identity up front
* uploads chunk first and write metadata last
* downloads are lazy and metadata-gated
* filename revisions are `uploadDate`-driven
* `delete()` is metadata-first
* `rename()` is metadata-only
* `find()` is the raw metadata cursor escape hatch
* `drop()` is best-effort, not self-verifying

That makes the module predictable, but only if your tests reflect the real guarantees instead of stronger assumptions. This chapter is the checklist for doing that well.



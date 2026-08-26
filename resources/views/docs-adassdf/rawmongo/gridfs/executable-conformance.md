---
title: Executable Conformance Suite
description: CHAPTER 19 — Executable Conformance Suite & Golden-Behavior Tests
section: rawmongo-gridfs
docPath: 1.x/rawmongo/gridfs/executable-conformance
category: Executable Conformance Suite
chapter: 1
sourceFile: src/rawmongo/gridfs/bucket.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---
This chapter turns the documented `GridFSBucket` contract into an executable verification suite. The goal is not to test MongoDB itself. The goal is to lock down the behaviors that `bucket.js` actually implements:

* two-collection bucket layout
* upload chunking
* metadata shape
* download reconstruction
* filename revision selection
* delete and rename behavior
* raw metadata cursor behavior
* best-effort `drop()` behavior
* important edge cases such as empty uploads and falsy metadata

Use this chapter when you need a regression suite before refactoring `bucket.js`, upgrading adjacent driver code, or validating a production deployment.

---

### **1. What This Suite Proves**

#### **1.1 Covered behavior**

| Area             | Verified behavior                                                                  |
| ---------------- | ---------------------------------------------------------------------------------- |
| Constructor      | binds `<bucket>.files` and `<bucket>.chunks`                                       |
| Upload           | splits data by `chunkSize`, stores chunks with `files_id`, `n`, and `Binary(data)` |
| Metadata         | writes `_id`, `length`, `chunkSize`, `uploadDate`, `filename`, `metadata`          |
| Empty files      | writes metadata with `length: 0` and no chunks                                     |
| Download by id   | reconstructs bytes from chunks sorted by `n`                                       |
| Download by name | selects revisions using `uploadDate` and `revision`                                |
| Delete           | removes metadata first, then chunks                                                |
| Rename           | updates only the `filename` metadata field                                         |
| Find             | returns metadata documents through a cursor                                        |
| Drop             | resolves even when collections are already absent                                  |
| Edge behavior    | falsy metadata becomes `null`                                                      |

#### **1.2 Not covered by this suite**

| Not covered                        | Why                                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------------- |
| MongoDB server correctness         | This suite assumes a working MongoDB-compatible server                                |
| Transaction behavior               | `GridFSBucket` does not expose transaction/session options for upload/delete/download |
| Automatic index creation           | The bucket does not create indexes                                                    |
| Full external GridFS driver parity | This suite tests RawMongo’s implementation, not another driver’s API                  |
| Browser runtime behavior           | The module imports Node streams and is server-side                                    |

> **Note**
> These tests are intentionally black-box from the bucket API, with raw collection inspection only where needed to confirm stored document shapes.

---

### **2. Test Harness Setup**

The examples below use Node’s built-in test runner.

#### **2.1 Suggested file name**

```text picker
test/gridfs-bucket.conformance.test.js
```

#### **2.2 Runtime requirements**

| Requirement                         | Reason                                                       |
| ----------------------------------- | ------------------------------------------------------------ |
| Node runtime with ESM support       | RawMongo source uses `import` / `export`                     |
| Reachable MongoDB-compatible server | Tests perform real inserts, finds, deletes, and drops        |
| RawMongo source available           | Imports use the project’s `src/rawmongo/index.js` entrypoint |

#### **2.3 Environment variable**

Use `RAWMONGO_TEST_URI` for the test database connection.

```bash picker
RAWMONGO_TEST_URI="mongodb://127.0.0.1:27017/rawmongo_gridfs_tests" node --test test/gridfs-bucket.conformance.test.js
```

If `RAWMONGO_TEST_URI` is not set, the examples default to:

```text picker
mongodb://127.0.0.1:27017/rawmongo_gridfs_tests
```

---

### **3. Complete Conformance Test File**

```js picker
import test from "node:test";
import assert from "node:assert/strict";
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";

import {
  MongoClient,
  GridFSBucket,
  ObjectId
} from "../src/rawmongo/index.js";

const uri =
  process.env.RAWMONGO_TEST_URI ||
  "mongodb://127.0.0.1:27017/rawmongo_gridfs_tests";

function uniqueBucketName(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

async function openTestContext(prefix, options = {}) {
  const client = await new MongoClient(uri).connect();
  const db = client.db();

  const bucketName = uniqueBucketName(prefix);
  const bucket = new GridFSBucket(db, {
    bucketName,
    ...options
  });

  await bucket.drop();

  return {
    client,
    db,
    bucket,
    bucketName,
    files: db.collection(`${bucketName}.files`),
    chunks: db.collection(`${bucketName}.chunks`)
  };
}

async function closeTestContext(ctx) {
  try {
    await ctx.bucket.drop();
  } finally {
    await ctx.client.close();
  }
}

async function readAll(readable) {
  const parts = [];

  for await (const chunk of readable) {
    parts.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  return Buffer.concat(parts);
}

test("constructor binds expected collection names and defaults", async () => {
  const ctx = await openTestContext("constructor_defaults");

  try {
    assert.equal(ctx.bucket.bucketName, ctx.bucketName);
    assert.equal(ctx.bucket.chunkSize, 255 * 1024);
    assert.equal(ctx.bucket.filesCollection.collectionName, `${ctx.bucketName}.files`);
    assert.equal(ctx.bucket.chunksCollection.collectionName, `${ctx.bucketName}.chunks`);
  } finally {
    await closeTestContext(ctx);
  }
});

test("custom chunkSize controls upload chunk splitting", async () => {
  const ctx = await openTestContext("chunk_split", { chunkSize: 4 });

  try {
    const id = new ObjectId();

    await pipeline(
      Readable.from([Buffer.from("ABCDEFGHIJ")]),
      ctx.bucket.openUploadStreamWithId(id, "ten.bin")
    );

    const fileDoc = await ctx.files.findOne({ _id: id });
    const chunkDocs = await ctx.chunks
      .find({ files_id: id })
      .sort({ n: 1 })
      .toArray();

    assert.equal(fileDoc.length, 10);
    assert.equal(fileDoc.chunkSize, 4);
    assert.equal(fileDoc.filename, "ten.bin");
    assert.deepEqual(chunkDocs.map((doc) => doc.n), [0, 1, 2]);
    assert.deepEqual(
      chunkDocs.map((doc) => doc.data.buffer.toString()),
      ["ABCD", "EFGH", "IJ"]
    );
  } finally {
    await closeTestContext(ctx);
  }
});

test("empty upload creates metadata and no chunks", async () => {
  const ctx = await openTestContext("empty_upload", { chunkSize: 4 });

  try {
    const id = new ObjectId();

    await pipeline(
      Readable.from([]),
      ctx.bucket.openUploadStreamWithId(id, "empty.bin")
    );

    const fileDoc = await ctx.files.findOne({ _id: id });
    const chunkDocs = await ctx.chunks.find({ files_id: id }).toArray();

    assert.ok(fileDoc);
    assert.equal(fileDoc.length, 0);
    assert.equal(fileDoc.filename, "empty.bin");
    assert.equal(chunkDocs.length, 0);
  } finally {
    await closeTestContext(ctx);
  }
});

test("falsy metadata is stored as null", async () => {
  const ctx = await openTestContext("falsy_metadata", { chunkSize: 4 });

  try {
    const cases = [
      ["false-metadata.bin", false],
      ["zero-metadata.bin", 0],
      ["empty-string-metadata.bin", ""],
      ["null-metadata.bin", null]
    ];

    for (const [filename, metadata] of cases) {
      const id = new ObjectId();

      await pipeline(
        Readable.from([Buffer.from("x")]),
        ctx.bucket.openUploadStreamWithId(id, filename, { metadata })
      );

      const fileDoc = await ctx.files.findOne({ _id: id });
      assert.equal(fileDoc.metadata, null);
    }
  } finally {
    await closeTestContext(ctx);
  }
});

test("truthy metadata is stored on the file document", async () => {
  const ctx = await openTestContext("truthy_metadata", { chunkSize: 4 });

  try {
    const id = new ObjectId();

    await pipeline(
      Readable.from([Buffer.from("metadata")]),
      ctx.bucket.openUploadStreamWithId(id, "meta.bin", {
        metadata: {
          ownerId: "user-1",
          contentType: "application/octet-stream"
        }
      })
    );

    const fileDoc = await ctx.files.findOne({ _id: id });

    assert.deepEqual(fileDoc.metadata, {
      ownerId: "user-1",
      contentType: "application/octet-stream"
    });
  } finally {
    await closeTestContext(ctx);
  }
});

test("download by id reconstructs uploaded bytes", async () => {
  const ctx = await openTestContext("download_by_id", { chunkSize: 3 });

  try {
    const id = new ObjectId();
    const payload = Buffer.from("download me");

    await pipeline(
      Readable.from([payload]),
      ctx.bucket.openUploadStreamWithId(id, "download.txt")
    );

    const downloaded = await readAll(ctx.bucket.openDownloadStream(id));

    assert.equal(downloaded.toString(), payload.toString());
  } finally {
    await closeTestContext(ctx);
  }
});

test("download by missing id fails with FileNotFound stream error", async () => {
  const ctx = await openTestContext("missing_id_download");

  try {
    const missingId = new ObjectId();

    await assert.rejects(
      async () => {
        await pipeline(
          ctx.bucket.openDownloadStream(missingId),
          new Writable({
            write(_chunk, _encoding, callback) {
              callback();
            }
          })
        );
      },
      (error) => error.message === `FileNotFound: ${missingId}`
    );
  } finally {
    await closeTestContext(ctx);
  }
});

test("download by filename defaults to latest revision", async () => {
  const ctx = await openTestContext("filename_latest", { chunkSize: 4 });

  try {
    const firstId = new ObjectId();
    const secondId = new ObjectId();

    await pipeline(
      Readable.from([Buffer.from("v1")]),
      ctx.bucket.openUploadStreamWithId(firstId, "report.txt")
    );

    await new Promise((resolve) => setTimeout(resolve, 5));

    await pipeline(
      Readable.from([Buffer.from("v2")]),
      ctx.bucket.openUploadStreamWithId(secondId, "report.txt")
    );

    const downloaded = await readAll(
      ctx.bucket.openDownloadStreamByName("report.txt")
    );

    assert.equal(downloaded.toString(), "v2");
  } finally {
    await closeTestContext(ctx);
  }
});

test("download by filename supports oldest and second-newest revisions", async () => {
  const ctx = await openTestContext("filename_revisions", { chunkSize: 4 });

  try {
    const versions = ["v1", "v2", "v3"];

    for (const version of versions) {
      await pipeline(
        Readable.from([Buffer.from(version)]),
        ctx.bucket.openUploadStreamWithId(new ObjectId(), "versioned.txt")
      );

      await new Promise((resolve) => setTimeout(resolve, 5));
    }

    const oldest = await readAll(
      ctx.bucket.openDownloadStreamByName("versioned.txt", { revision: 0 })
    );

    const secondNewest = await readAll(
      ctx.bucket.openDownloadStreamByName("versioned.txt", { revision: -2 })
    );

    assert.equal(oldest.toString(), "v1");
    assert.equal(secondNewest.toString(), "v2");
  } finally {
    await closeTestContext(ctx);
  }
});

test("download by missing filename fails with FileNotFound stream error", async () => {
  const ctx = await openTestContext("missing_name_download");

  try {
    await assert.rejects(
      async () => {
        await pipeline(
          ctx.bucket.openDownloadStreamByName("missing.txt"),
          new Writable({
            write(_chunk, _encoding, callback) {
              callback();
            }
          })
        );
      },
      (error) => error.message === "FileNotFound: missing.txt"
    );
  } finally {
    await closeTestContext(ctx);
  }
});

test("rename updates filename only and preserves id", async () => {
  const ctx = await openTestContext("rename_file", { chunkSize: 4 });

  try {
    const id = new ObjectId();

    await pipeline(
      Readable.from([Buffer.from("rename")]),
      ctx.bucket.openUploadStreamWithId(id, "before.txt")
    );

    const before = await ctx.files.findOne({ _id: id });

    await ctx.bucket.rename(id, "after.txt");

    const after = await ctx.files.findOne({ _id: id });

    assert.equal(String(after._id), String(id));
    assert.equal(after.filename, "after.txt");
    assert.equal(after.length, before.length);
    assert.equal(+after.uploadDate, +before.uploadDate);
  } finally {
    await closeTestContext(ctx);
  }
});

test("rename missing id rejects with FileNotFound", async () => {
  const ctx = await openTestContext("rename_missing");

  try {
    const id = new ObjectId();

    await assert.rejects(
      () => ctx.bucket.rename(id, "new-name.txt"),
      (error) => error.message === `FileNotFound: ${id}`
    );
  } finally {
    await closeTestContext(ctx);
  }
});

test("delete removes metadata and chunks", async () => {
  const ctx = await openTestContext("delete_file", { chunkSize: 4 });

  try {
    const id = new ObjectId();

    await pipeline(
      Readable.from([Buffer.from("delete-me")]),
      ctx.bucket.openUploadStreamWithId(id, "delete.txt")
    );

    await ctx.bucket.delete(id);

    const fileDoc = await ctx.files.findOne({ _id: id });
    const chunkDocs = await ctx.chunks.find({ files_id: id }).toArray();

    assert.equal(fileDoc, null);
    assert.equal(chunkDocs.length, 0);
  } finally {
    await closeTestContext(ctx);
  }
});

test("delete missing id rejects with FileNotFound", async () => {
  const ctx = await openTestContext("delete_missing");

  try {
    const id = new ObjectId();

    await assert.rejects(
      () => ctx.bucket.delete(id),
      (error) => error.message === `FileNotFound: ${id}`
    );
  } finally {
    await closeTestContext(ctx);
  }
});

test("find returns metadata cursor and does not return chunks", async () => {
  const ctx = await openTestContext("find_metadata", { chunkSize: 4 });

  try {
    const id = new ObjectId();

    await pipeline(
      Readable.from([Buffer.from("metadata cursor")]),
      ctx.bucket.openUploadStreamWithId(id, "cursor.txt", {
        metadata: { group: "cursor-test" }
      })
    );

    const rows = await ctx.bucket
      .find({ "metadata.group": "cursor-test" })
      .sort({ uploadDate: -1 })
      .project({
        filename: 1,
        length: 1,
        metadata: 1
      })
      .limit(10)
      .toArray();

    assert.equal(rows.length, 1);
    assert.equal(rows[0].filename, "cursor.txt");
    assert.equal(rows[0].length, Buffer.byteLength("metadata cursor"));
    assert.equal(rows[0].data, undefined);
  } finally {
    await closeTestContext(ctx);
  }
});

test("drop resolves even when bucket collections do not exist", async () => {
  const ctx = await openTestContext("drop_missing");

  try {
    await ctx.bucket.drop();
    await ctx.bucket.drop();

    assert.ok(true);
  } finally {
    await closeTestContext(ctx);
  }
});
```

---

### **4. Reading the Test Results**

#### **4.1 Expected success profile**

A healthy `GridFSBucket` implementation should pass all tests without special ordering dependencies.

Each test creates a unique bucket name, so tests can run independently and should not collide with one another.

#### **4.2 Common failure meanings**

| Failing test         | Likely changed behavior                                        |
| -------------------- | -------------------------------------------------------------- |
| constructor defaults | default bucket name, chunk size, or collection binding changed |
| custom chunk split   | upload buffering or `chunkSize` handling changed               |
| empty upload         | finalization behavior changed                                  |
| falsy metadata       | metadata normalization changed                                 |
| download by id       | chunk reconstruction or `Binary` handling changed              |
| filename latest      | default revision changed                                       |
| filename revisions   | revision sort/skip math changed                                |
| missing download     | stream error behavior changed                                  |
| rename               | rename is no longer metadata-only                              |
| delete               | delete order or chunk cleanup changed                          |
| find metadata        | `find(...)` no longer returns raw metadata cursor behavior     |
| drop twice           | `drop()` no longer suppresses missing-collection failures      |

> **Tip**
> If one of these failures is intentional, update the documentation and migration notes in the same release as the source change.

---

### **5. Optional Tests for Known Edge Boundaries**

The tests above focus on normal and documented edge behavior. The following optional tests prove dangerous boundaries that production wrappers should usually prevent.

#### **5.1 Nullish explicit id can create mismatched storage**

This test demonstrates why wrappers should reject `null` and `undefined` ids for `openUploadStreamWithId(...)`.

```js picker
test("optional: nullish explicit id is unsafe and should be wrapper-rejected", async () => {
  const ctx = await openTestContext("nullish_id", { chunkSize: 4 });

  try {
    await pipeline(
      Readable.from([Buffer.from("unsafe")]),
      ctx.bucket.openUploadStreamWithId(undefined, "unsafe.bin")
    );

    const files = await ctx.files.find({ filename: "unsafe.bin" }).toArray();
    const chunks = await ctx.chunks.find({ files_id: undefined }).toArray();

    assert.equal(files.length, 1);
    assert.equal(chunks.length > 0, true);

    // The exact ObjectId is generated by the adjacent collection insert layer,
    // while chunks were written with files_id: undefined.
    assert.notEqual(files[0]._id, undefined);
  } finally {
    await closeTestContext(ctx);
  }
});
```

#### **5.2 Why this test is optional**

It intentionally verifies a bad calling pattern. Most applications should not rely on this behavior. They should prevent it.

Use it only if your team wants regression coverage around known unsafe inputs.

---

### **6. Golden Fixtures**

Golden fixtures are fixed byte inputs that make chunking behavior easy to inspect.

#### **6.1 Fixture table for `chunkSize: 4`**

| Payload        | Expected chunks          |
| -------------- | ------------------------ |
| `""`           | no chunks                |
| `"A"`          | `["A"]`                  |
| `"ABCD"`       | `["ABCD"]`               |
| `"ABCDE"`      | `["ABCD", "E"]`          |
| `"ABCDEFGHIJ"` | `["ABCD", "EFGH", "IJ"]` |

#### **6.2 Reusable assertion helper**

```js picker
async function assertStoredChunks(ctx, id, expectedStrings) {
  const chunkDocs = await ctx.chunks
    .find({ files_id: id })
    .sort({ n: 1 })
    .toArray();

  assert.deepEqual(
    chunkDocs.map((doc) => doc.data.buffer.toString()),
    expectedStrings
  );

  assert.deepEqual(
    chunkDocs.map((doc) => doc.n),
    expectedStrings.map((_value, index) => index)
  );
}
```

#### **6.3 Fixture test**

```js picker
test("golden chunk fixtures for chunkSize 4", async () => {
  const ctx = await openTestContext("golden_chunks", { chunkSize: 4 });

  try {
    const cases = [
      ["empty", "", []],
      ["one", "A", ["A"]],
      ["exact", "ABCD", ["ABCD"]],
      ["remainder", "ABCDE", ["ABCD", "E"]],
      ["multi", "ABCDEFGHIJ", ["ABCD", "EFGH", "IJ"]]
    ];

    for (const [name, payload, expectedChunks] of cases) {
      const id = new ObjectId();

      await pipeline(
        Readable.from([Buffer.from(payload)]),
        ctx.bucket.openUploadStreamWithId(id, `${name}.bin`)
      );

      await assertStoredChunks(ctx, id, expectedChunks);
    }
  } finally {
    await closeTestContext(ctx);
  }
});
```

---

### **7. CI Integration Guidance**

#### **7.1 Recommended CI command**

```bash picker
RAWMONGO_TEST_URI="mongodb://127.0.0.1:27017/rawmongo_gridfs_tests" \
node --test test/gridfs-bucket.conformance.test.js
```

#### **7.2 CI safety rules**

| Rule                                   | Reason                                         |
| -------------------------------------- | ---------------------------------------------- |
| Use a dedicated test database          | Tests create and drop bucket collections       |
| Use unique bucket names                | Prevents test collisions                       |
| Always call `bucket.drop()` in cleanup | Removes test metadata and chunks               |
| Do not point tests at production       | The suite performs destructive cleanup         |
| Run with a clean URI per environment   | Avoids cross-branch or cross-job contamination |

> **Warning**
> These tests call `drop()` on generated bucket collections. They are safe for a dedicated test database, not for shared production data.

---

### **8. Refactor Gate: Minimum Tests Before Merge**

Before merging changes to `bucket.js`, run at least these tests:

| Required test            | Protects                   |
| ------------------------ | -------------------------- |
| constructor defaults     | bucket binding             |
| custom chunk splitting   | upload chunk loop          |
| empty upload             | finalization behavior      |
| download by id           | reconstruction path        |
| filename latest revision | default revision behavior  |
| filename oldest revision | `revision: 0` behavior     |
| rename                   | metadata-only update       |
| delete                   | metadata and chunk cleanup |
| missing download         | stream error semantics     |
| drop twice               | best-effort drop semantics |

If any of these fail because behavior intentionally changed, the release needs updated API docs, troubleshooting notes, and compatibility guidance.

---

### **9. Summary**

A strong `GridFSBucket` test suite should act like an executable version of the documentation:

* it verifies the two-collection layout
* it proves chunk splitting and metadata writing
* it confirms download reconstruction
* it locks down filename revision semantics
* it confirms management method behavior
* it captures edge behavior such as empty uploads and falsy metadata
* it protects the raw metadata cursor contract
* it verifies that `drop()` remains best-effort unless intentionally changed

This suite is intentionally small enough to run in CI, but broad enough to catch the changes most likely to break real applications.


---
title: Extension 
description: CHAPTER 8 — Safe Extension Patterns, Wrappers & Anti-Patterns
section: rawmongo-gridfs
docPath: 1.x/rawmongo/gridfs/extension
category: Extension Patterns
chapter: 1
sourceFile: src/rawmongo/gridfs/bucket.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter is about **how to build on top of** `GridFSBucket` without accidentally fighting its design. The module is small, stream-based, and deliberately thin. That gives you useful extension points, but they are not the same as formal plugin hooks. The safest long-term approach is usually **composition first**, **subclassing only when you mean to change behavior**, and **raw collection access only for maintenance or advanced operational needs**.

---

### **1. What the Source Actually Exposes as Extension Seams**

`GridFSBucket` is not a framework with middleware, observers, or lifecycle hooks. The extension seams come from its plain class shape and from the fact that some lower-level objects are visible.

#### **1.1 Real seams you can build on**

| Seam                                                       | What it gives you                            | Stability                                                             |
| ---------------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------- |
| Constructor options                                        | Bucket name and fixed chunk size             | ✅ Public API                                                          |
| Public instance methods                                    | Upload, download, rename, delete, find, drop | ✅ Public API                                                          |
| `openUploadStreamWithId(...)`                              | Caller-controlled file identity              | ✅ Public API                                                          |
| `find(...)` returning a raw `FindCursor`                   | Full metadata-query escape hatch             | ✅ Public API                                                          |
| `filesCollection` / `chunksCollection` instance properties | Direct raw collection access                 | ⚠️ Visible and useful, but better treated as non-stable               |
| Ordinary class inheritance                                 | Method override capability                   | ⚠️ Technically possible; not presented as a formal extension contract |

#### **1.2 Things that are *not* extension hooks**

| Internal detail                                         | Why not to build on it                                      |
| ------------------------------------------------------- | ----------------------------------------------------------- |
| `internalBuffer` in upload methods                      | Closure-local implementation detail                         |
| `saveChunk()` helper                                    | Closure-local implementation detail                         |
| `chunkIndex` / `totalLength` locals                     | Not exposed outside the returned stream                     |
| Exact `Buffer.concat(...)` and `subarray(...)` strategy | Useful to understand, not safe to depend on as a contract   |
| The custom `read(size)` parameter being ignored         | Current behavior, not a public promise                      |
| Silent `.catch(() => {})` in `drop()`                   | Observable behavior, but not a good place to hang app logic |

> **Note**
> The biggest design clue is that most upload and download state lives inside the returned stream closures, not on the bucket instance itself. That is one reason composition is usually safer than deep inheritance.

---

### **2. Choosing the Right Extension Strategy**

#### **2.1 Decision table**

| Goal                                                                   | Best strategy              | Why                                                                  |
| ---------------------------------------------------------------------- | -------------------------- | -------------------------------------------------------------------- |
| Add validation, auth checks, naming rules, or app-level metadata rules | Composition                | Keeps RawMongo behavior intact and puts policy in your own layer     |
| Add a domain-specific storage service, such as avatars or invoices     | Composition                | Clear boundary, easy to test, no need to override stream internals   |
| Change how uploads are created before calling the real bucket logic    | Subclassing or composition | Subclassing works, but composition is usually easier to reason about |
| Add indexes or run integrity checks                                    | Raw collection access      | Bucket does not provide index-management helpers                     |
| Repair orphan chunks or inspect bucket internals                       | Raw collection access      | This is operational maintenance, not normal bucket usage             |
| Change chunking algorithm or stream semantics                          | Your own wrapper or fork   | Bucket has no protected hook for internal chunking stages            |

#### **2.2 Default recommendation**

> **Tip**
> Treat `GridFSBucket` as a storage primitive. Wrap it with your own service class rather than turning it into your entire file policy layer.

---

### **3. Composition-First Wrapper Pattern**

Composition means your class **owns** a `GridFSBucket` instance instead of inheriting from it.

#### **3.1 Why composition fits this module**

Composition matches the source well because:

* the bucket already exposes the full storage API you need
* there are no protected hooks designed for subclasses
* upload and download behavior is stream-based and self-contained
* you can still drop down to `find(...)`, `filesCollection`, or `chunksCollection` when you need more control

#### **3.2 Example: domain-specific file service**

```js picker
import { GridFSBucket, ObjectId } from "#rawmongo";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export class AvatarStore {
  constructor(db) {
    this.bucket = new GridFSBucket(db, {
      bucketName: "avatars",
      chunkSize: 255 * 1024
    });
  }

  async uploadAvatar(userId, buffer, contentType = "application/octet-stream") {
    const fileId = new ObjectId();

    await pipeline(
      Readable.from([buffer]),
      this.bucket.openUploadStreamWithId(fileId, `avatar-${userId}`, {
        metadata: {
          userId,
          purpose: "avatar",
          contentType
        }
      })
    );

    return fileId;
  }

  openAvatarDownload(fileId) {
    return this.bucket.openDownloadStream(fileId);
  }

  async listUserAvatars(userId) {
    return this.bucket
      .find({ "metadata.userId": userId })
      .sort({ uploadDate: -1 })
      .project({
        filename: 1,
        uploadDate: 1,
        length: 1,
        metadata: 1
      })
      .toArray();
  }

  async deleteAvatar(fileId) {
    await this.bucket.delete(fileId);
  }
}
```

#### **3.3 Why this wrapper is safe**

It does not change bucket semantics. It only:

* selects a bucket name
* chooses metadata conventions
* supplies a caller-visible id
* narrows the metadata query shape to one application use case

That is the sweet spot for most production code.

---

### **4. Policy Layering That Belongs *Outside* the Bucket**

The bucket source does not validate filenames, sanitize metadata, enforce quotas, or check authorization. Those concerns belong in your wrapper.

#### **4.1 Filename and metadata validation**

```js picker
function assertSafeFilename(filename) {
  if (typeof filename !== "string" || filename.length === 0) {
    throw new Error("filename must be a non-empty string");
  }

  if (filename.includes("\0")) {
    throw new Error("filename contains a NUL byte");
  }
}

function assertMetadataShape(metadata) {
  if (metadata != null && typeof metadata !== "object") {
    throw new Error("metadata must be an object or null");
  }
}
```

#### **4.2 Upload wrapper with validation**

```js picker
import { GridFSBucket, ObjectId } from "#rawmongo";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export class ValidatedFileStore {
  constructor(db, options = {}) {
    this.bucket = new GridFSBucket(db, {
      bucketName: options.bucketName || "validated-files",
      chunkSize: options.chunkSize || 255 * 1024
    });
  }

  async uploadBuffer(filename, buffer, metadata = null) {
    assertSafeFilename(filename);
    assertMetadataShape(metadata);

    const fileId = new ObjectId();

    await pipeline(
      Readable.from([buffer]),
      this.bucket.openUploadStreamWithId(fileId, filename, { metadata })
    );

    return fileId;
  }
}
```

#### **4.3 Why this belongs outside**

`GridFSBucket` intentionally stores:

* `filename` as given
* `metadata` as `options.metadata || null`

If your application needs stronger rules, it should enforce them before the bucket sees the input.

> **Warning**
> If you skip validation and later expose `bucket.find(...)` to user-driven queries, you can end up mixing untrusted data storage with untrusted query construction.

---

### **5. Subclassing: What Works, What to Watch**

Subclassing is possible because `GridFSBucket` is a plain exported class. It is useful when you want to keep the same overall surface but change selected entry points.

#### **5.1 Important inheritance fact from the source**

`openUploadStream(...)` calls:

```js picker
this.openUploadStreamWithId(new ObjectId(), filename, options)
```

That means if you override `openUploadStreamWithId(...)` in a subclass, **both** upload entry points will flow through your override.

That is a real and useful extension seam.

#### **5.2 Safe subclass example**

```js picker
import { GridFSBucket } from "#rawmongo";

export class StrictBucket extends GridFSBucket {
  openUploadStreamWithId(id, filename, options = {}) {
    if (typeof filename !== "string" || filename.length === 0) {
      throw new Error("filename must be a non-empty string");
    }

    if (options.metadata != null && typeof options.metadata !== "object") {
      throw new Error("metadata must be an object or null");
    }

    return super.openUploadStreamWithId(id, filename, options);
  }

  async deleteIfExists(id) {
    try {
      await this.delete(id);
      return true;
    } catch (err) {
      if (err.message === `FileNotFound: ${id}`) {
        return false;
      }
      throw err;
    }
  }
}
```

#### **5.3 Why this subclass is reasonable**

It preserves the bucket’s core contract:

* upload methods still return `Writable`
* delete still delegates to the bucket’s actual delete logic
* new convenience behavior is clearly additive

#### **5.4 Subclassing risks**

| Risk                                                                       | Why it matters                                                              |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Overriding stream methods but returning something other than a Node stream | Breaks caller expectations                                                  |
| Mutating `bucketName` after `super(...)`                                   | Does not rebind `filesCollection` or `chunksCollection`                     |
| Reimplementing upload internals casually                                   | Easy to lose chunk ordering, length accounting, or final metadata insertion |
| Changing error shape silently                                              | Higher-level code may already depend on `FileNotFound: ...` behavior        |
| Adding hidden buffering                                                    | Can defeat the bucket’s stream-oriented design                              |

> **Warning**
> Subclassing is best when you are enforcing rules *before* delegating to `super`, not when you are trying to partially rewrite the internal chunking flow.

---

### **6. Raw Collection Escape Hatches**

The bucket deliberately leaves enough surface visible for advanced operations.

#### **6.1 Why these escape hatches exist**

The class stores:

* `this.filesCollection`
* `this.chunksCollection`

and it binds them from predictable collection names:

* `${bucketName}.files`
* `${bucketName}.chunks`

That means advanced callers can do real maintenance work without forking the module.

#### **6.2 Appropriate uses**

| Use case                     | Good fit for raw collection access? | Why                                                    |
| ---------------------------- | ----------------------------------- | ------------------------------------------------------ |
| Create indexes               | Yes                                 | Bucket does not create them                            |
| Inspect orphan chunks        | Yes                                 | Bucket API does not expose chunk-level integrity scans |
| Repair known-bad data        | Yes                                 | Maintenance often needs direct collection operations   |
| Day-to-day uploads/downloads | No                                  | The bucket API already handles those well              |
| Business-policy validation   | No                                  | Better handled above the bucket, not below it          |

#### **6.3 Index bootstrap helper**

```js picker
export async function ensureUploadBucketIndexes(db) {
  const files = db.collection("uploads.files");
  const chunks = db.collection("uploads.chunks");

  await chunks.createIndex({ files_id: 1, n: 1 });
  await files.createIndex({ filename: 1, uploadDate: -1 });
}
```

#### **6.4 Integrity-check helper**

```js picker
export async function inspectFileConsistency(db, bucketName, fileId) {
  const files = db.collection(`${bucketName}.files`);
  const chunks = db.collection(`${bucketName}.chunks`);

  const fileDoc = await files.findOne({ _id: fileId });
  const chunkDocs = await chunks.find({ files_id: fileId }).sort({ n: 1 }).toArray();

  const computedLength = chunkDocs.reduce(
    (sum, doc) => sum + doc.data.buffer.length,
    0
  );

  return {
    fileExists: !!fileDoc,
    filename: fileDoc?.filename ?? null,
    storedLength: fileDoc?.length ?? null,
    computedLength,
    chunkNumbers: chunkDocs.map((doc) => doc.n)
  };
}
```

#### **6.5 Stability guidance**

> **⚠️ Needs discipline**
> Raw collection access is powerful, but it should be treated as an operational tool, not your primary application API.

---

### **7. Metadata Query Adapters**

Because `find(...)` returns a raw `FindCursor`, it is the cleanest place to build higher-level listing helpers.

#### **7.1 Example: reusable metadata query helper**

```js picker
export function recentFilesByOwner(bucket, ownerId, limit = 20) {
  return bucket
    .find({ "metadata.ownerId": ownerId })
    .sort({ uploadDate: -1, _id: 1 })
    .project({
      filename: 1,
      uploadDate: 1,
      length: 1,
      metadata: 1
    })
    .limit(limit);
}
```

Consumers can still decide whether to:

* call `.toArray()`
* iterate with `for await...of`
* apply more cursor modifiers

#### **7.2 Why this is better than hiding the cursor entirely**

The bucket source already gives you the raw cursor. Lean into that when you need flexible metadata access instead of rebuilding a second query abstraction on top.

> **Tip**
> Wrap common metadata filters, not the entire cursor API.

---

### **8. Anti-Patterns**

These are the most common ways to make a bucket integration fragile.

#### **8.1 Anti-pattern matrix**

| Anti-pattern                                              | Why it is risky                                                               | Safer alternative                                              |
| --------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Using `openUploadStream(...)` when the id matters later   | Generated id is hidden in this implementation                                 | Use `openUploadStreamWithId(...)`                              |
| Mutating `bucket.bucketName` after construction           | Collection handles stay bound to the original bucket                          | Create a new bucket instance                                   |
| Treating `drop()` success as proof of removal             | Drop errors are swallowed                                                     | Verify through `db.collections()` or raw queries               |
| Building app logic around raw chunk document `_id` values | Bucket does not use or expose them                                            | Use file `_id` plus chunk `n` when you need identity reasoning |
| Storing secrets in `metadata` casually                    | Metadata is stored directly in the file document                              | Store only queryable, intended application metadata            |
| Swallowing upload stream errors                           | Partial chunk writes can already have happened                                | Use `pipeline(...)` and handle failure explicitly              |
| Using filename as the only hot-path identity              | Filename lookup adds revision selection and can be ambiguous across revisions | Store and reuse `_id` values                                   |
| Extending by monkey-patching internal closures            | Those internals are not exposed as hooks                                      | Wrap or subclass at public method boundaries                   |
| Calling `toArray()` on unbounded file listings            | Can materialize too much metadata at once                                     | Page, limit, or async iterate                                  |

#### **8.2 Especially fragile pattern: post-construction mutation**

```js picker
const bucket = new GridFSBucket(db, { bucketName: "uploads" });

bucket.bucketName = "avatars"; // Bad assumption
```

Why this is wrong:

* `bucket.bucketName` changes
* `bucket.filesCollection` still points at `uploads.files`
* `bucket.chunksCollection` still points at `uploads.chunks`

The constructor bound those handles once. They do not auto-refresh.

---

### **9. Contract-Preservation Checklist for Wrappers**

When you build your own wrapper or subclass, check these items.

| Question                                                                    | Why it matters                                   |
| --------------------------------------------------------------------------- | ------------------------------------------------ |
| Does upload still complete only when the stream finishes successfully?      | Bucket upload success is stream-lifecycle based  |
| Do overridden upload methods still return a `Writable`?                     | Callers expect stream semantics                  |
| Do overridden download methods still return a `Readable`?                   | Callers expect stream semantics                  |
| Are missing-file errors still translated consistently?                      | App code may already depend on those paths       |
| Are you preserving id-based access when deterministic identity matters?     | Filename lookup is not the same as file identity |
| Are you validating metadata before it becomes persisted queryable state?    | Bucket stores metadata directly                  |
| Are you avoiding hidden changes to chunk-size semantics?                    | Bucket uses a fixed instance-level chunk size    |
| Are you verifying destructive maintenance actions separately from `drop()`? | Bucket does not confirm drop success             |

> **Tip**
> The safest wrappers are narrow. They add policy, naming, validation, and indexing strategy without changing the bucket’s stream contract.

---

### **10. Testing Your Extension Layer**

If you build on top of `GridFSBucket`, test your wrapper separately from the raw bucket invariants.

#### **10.1 Minimum test set**

| Test                                                                                   | Why it matters                      |
| -------------------------------------------------------------------------------------- | ----------------------------------- |
| Wrapper returns a caller-visible file id                                               | Confirms id ownership policy        |
| Upload wrapper actually stores your metadata conventions                               | Confirms policy layer is wired in   |
| Download wrapper returns a stream, not buffered bytes, unless buffering is intentional | Preserves storage contract          |
| Rename/delete helpers keep exact behavior you expect                                   | Avoids accidental semantic drift    |
| Validation rejects bad input before persistence                                        | Confirms policy layer is doing work |
| Raw maintenance helpers only touch the intended bucket collections                     | Protects operational tooling        |

#### **10.2 Example wrapper test idea**

```js picker
const store = new AvatarStore(db);

const fileId = await store.uploadAvatar("u1", Buffer.from("abc"), "text/plain");
const files = await store.bucket.find({ _id: fileId }).limit(1).toArray();

console.log(files[0].metadata.userId); // should be "u1"
```

This kind of test proves your application policy layer, not just the bucket itself.

---

### **11. Summary**

`GridFSBucket` is intentionally simple, which makes it easy to extend **if** you extend it at the right level.

The safest pattern is:

1. create a bucket instance with the right `bucketName` and `chunkSize`
2. wrap it in a domain-specific service
3. put validation, naming, auth, and metadata policy in that wrapper
4. use raw collection access only for indexes and maintenance
5. subclass only when you deliberately want to change public entry-point behavior

That approach respects what the source actually exposes, avoids depending on closure-local internals, and keeps your long-term maintenance cost low.

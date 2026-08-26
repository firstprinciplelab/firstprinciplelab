---
title: Change Management
description: CHAPTER 18 — Change Management, Compatibility Risk & Upgrade Review
docPath: 1.x/rawmongo/gridfs/extension
category: Change Management
chapter: 1
sourceFile: src/rawmongo/gridfs/bucket.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter defines how to reason about future changes to `GridFSBucket`. The source does not declare a formal semantic-versioning policy for this class, so this chapter does **not** invent one. Instead, it classifies source-level changes by their practical impact on users who already depend on the current behavior.

The safest rule for maintainers is:

> **Any change to stream shape, storage layout, error strings, collection naming, chunk ordering, or cleanup behavior should be treated as user-visible unless proven otherwise.**

---

### **1. What Counts as the Public Contract**

`GridFSBucket` has a small public surface, but its observable behavior includes more than method names.

#### **1.1 Public API shape**

| Contract area          | Publicly observable behavior                                          |
| ---------------------- | --------------------------------------------------------------------- |
| Class export           | `GridFSBucket` is exported from RawMongo’s main entrypoint            |
| Constructor            | Accepts `db` and optional bucket configuration                        |
| Upload methods         | Return Node `Writable` streams                                        |
| Download methods       | Return Node `Readable` streams                                        |
| Management methods     | `delete`, `rename`, `find`, and `drop` exist                          |
| Metadata query path    | `find(...)` returns the raw metadata cursor                           |
| Storage layout         | Uses `<bucket>.files` and `<bucket>.chunks`                           |
| Stored document shapes | Writes predictable metadata and chunk documents                       |
| Error behavior         | Uses visible `FileNotFound: ...` and upload metadata failure messages |

#### **1.2 Important observable internals**

These are not ideal public APIs, but users may reasonably observe them because they are visible or operationally important.

| Observable detail                                            | Why it matters                                                  |
| ------------------------------------------------------------ | --------------------------------------------------------------- |
| `filesCollection` and `chunksCollection` instance properties | Users can create indexes, watch collections, or run maintenance |
| `bucketName` and `chunkSize` instance fields                 | Useful for diagnostics and wrappers                             |
| Metadata-last upload finalization                            | Determines orphan-chunk failure mode                            |
| Metadata-first delete                                        | Determines delete failure window                                |
| Silent `drop()` errors                                       | Determines cleanup verification requirements                    |
| Hidden generated id in `openUploadStream(...)`               | Determines why callers use `openUploadStreamWithId(...)`        |

> **Warning**
> Even if a field is not explicitly documented as stable in the source, changing it can still break real wrappers, tests, and operational tooling.

---

### **2. Compatibility Risk Levels**

Use this classification when reviewing a future edit.

| Risk level | Meaning                                                                                           | Examples                                                                                |
| ---------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Low        | Does not change public method names, return types, stored shapes, error behavior, or side effects | refactoring local variable names, clarifying comments                                   |
| Medium     | Adds behavior without replacing current behavior                                                  | adding optional validation helpers outside the class, adding new methods                |
| High       | Changes observable behavior that callers may already depend on                                    | changing defaults, stream return shapes, error strings, or stored document fields       |
| Breaking   | Existing correct usage can fail, store different data, or read different data                     | changing collection names, upload order, revision semantics, or `find(...)` return type |

---

### **3. Change Impact Matrix**

#### **3.1 Constructor changes**

| Change                                         | Compatibility risk | Why                                                               |
| ---------------------------------------------- | -----------------: | ----------------------------------------------------------------- |
| Rename `bucketName` option                     |           Breaking | Existing constructor calls stop configuring the intended bucket   |
| Rename `chunkSize` option                      |           Breaking | Existing chunk sizing stops working                               |
| Change default bucket name from `"fs"`         |           Breaking | Existing default users read/write different collections           |
| Change default chunk size                      |               High | New uploads get different chunk layout                            |
| Add strict `bucketName` validation             |               High | Previously accepted truthy non-string values would fail           |
| Add strict `chunkSize` validation              |               High | Previously accepted invalid values would fail earlier             |
| Add automatic index creation in constructor    |     Medium to High | Constructor would gain database side effects                      |
| Delay collection binding until first operation |             Medium | Mutating `bucketName` after construction might behave differently |

#### **3.2 Upload changes**

| Change                                                              | Compatibility risk | Why                                                  |      |                               |
| ------------------------------------------------------------------- | -----------------: | ---------------------------------------------------- | ---- | ----------------------------- |
| Make `openUploadStream(...)` return something other than `Writable` |           Breaking | Existing stream pipelines fail                       |      |                               |
| Attach generated id to the returned stream                          |             Medium | Additive if stream behavior is preserved             |      |                               |
| Return metadata from upload methods instead of a stream             |           Breaking | Completely changes usage model                       |      |                               |
| Change chunk document fields                                        |           Breaking | Downloads, audits, and raw maintenance scripts break |      |                               |
| Change metadata document fields                                     |           Breaking | Metadata queries and revision selection can break    |      |                               |
| Change chunk numbering from zero-based                              |           Breaking | Download order and integrity tools break             |      |                               |
| Insert metadata before chunks                                       |               High | Failure windows and read visibility change           |      |                               |
| Add rollback cleanup on upload failure                              |     Medium to High | Usually beneficial, but operational behavior changes |      |                               |
| Preserve falsy metadata instead of `options.metadata                |                    | null`                                                | High | Stored metadata values change |
| Add per-upload `chunkSize` support                                  |             Medium | Additive if bucket-level default still works         |      |                               |

#### **3.3 Download changes**

| Change                                                     | Compatibility risk | Why                                                       |
| ---------------------------------------------------------- | -----------------: | --------------------------------------------------------- |
| Make download methods throw synchronously on missing files |           Breaking | Current behavior is stream error emission                 |
| Change download return type from `Readable`                |           Breaking | Existing `pipeline(...)` and async iteration fail         |
| Change chunk sort from `{ n: 1 }`                          |           Breaking | File bytes can be reconstructed incorrectly               |
| Add byte-range options                                     |             Medium | Additive if default full-file behavior remains            |
| Validate chunk count or length during download             |     Medium to High | Corrupt files may fail earlier than before                |
| Return metadata alongside bytes                            |             Medium | Additive only if stream contract is unchanged             |
| Change filename revision default from `-1`                 |           Breaking | Name-based downloads return different files               |
| Add secondary revision tie-break sort                      |     Medium to High | Improves determinism but can change selected file in ties |

#### **3.4 Management method changes**

| Change                                                         | Compatibility risk | Why                                                      |
| -------------------------------------------------------------- | -----------------: | -------------------------------------------------------- |
| Make `delete(id)` delete chunks before metadata                |               High | Failure window changes                                   |
| Make `delete(id)` clean orphan chunks when metadata is missing |             Medium | Helpful but changes missing-file semantics               |
| Make `delete(id)` return delete results                        |      Low to Medium | Additive if it still resolves as before                  |
| Change `rename(...)` to update `uploadDate`                    |               High | Revision ordering changes                                |
| Change `rename(...)` to alter chunks                           |           Breaking | Rename is currently metadata-only                        |
| Make `find(...)` return a bucket wrapper instead of raw cursor |           Breaking | Existing cursor chaining breaks                          |
| Make `drop()` throw on collection-drop errors                  |               High | Existing callers relying on best-effort cleanup may fail |
| Make `drop()` return detailed results                          |             Medium | Additive if errors remain compatible                     |

---

### **4. Error-String Compatibility**

The bucket currently exposes a small set of exact error strings.

#### **4.1 Treat these as compatibility-sensitive**

| Error string                  | Why users may depend on it                                                  |
| ----------------------------- | --------------------------------------------------------------------------- |
| `FileNotFound: <id>`          | Used to detect missing id-based files, delete misses, and rename misses     |
| `FileNotFound: <filename>`    | Used to detect missing filename revisions                                   |
| `File metadata insert failed` | Used to distinguish unacknowledged metadata insert from other upload errors |

#### **4.2 Safer future pattern**

A future version could add structured error classes while keeping messages compatible.

```js picker
class GridFSFileNotFoundError extends Error {
  constructor(identifier) {
    super(`FileNotFound: ${identifier}`);
    this.name = "GridFSFileNotFoundError";
    this.identifier = identifier;
  }
}
```

#### **4.3 Compatibility guidance**

| Change                                                          |          Risk |
| --------------------------------------------------------------- | ------------: |
| Add `name` or extra fields to errors while preserving `message` | Low to Medium |
| Change exact message text                                       |          High |
| Replace stream error with synchronous throw                     |      Breaking |
| Swallow missing-file errors silently                            |      Breaking |

> **Tip**
> If structured errors are added later, preserve the current message strings for at least one compatibility window.

---

### **5. Storage-Layout Compatibility**

The storage layout is one of the most important compatibility boundaries.

#### **5.1 Current file document shape**

```js picker
{
  _id,
  length,
  chunkSize,
  uploadDate,
  filename,
  metadata
}
```

#### **5.2 Current chunk document shape**

```js picker
{
  files_id,
  n,
  data: new Binary(data)
}
```

#### **5.3 High-risk storage changes**

| Change                                  | Why it is risky                                   |
| --------------------------------------- | ------------------------------------------------- |
| Renaming `files_id`                     | Existing downloads cannot find chunks             |
| Renaming `n`                            | Existing downloads cannot sort chunks             |
| Storing raw buffers instead of `Binary` | Existing read path expects `chunkDoc.data.buffer` |
| Renaming `filename`                     | Filename download and metadata queries break      |
| Removing `uploadDate`                   | Revision selection breaks                         |
| Changing `_id` generation behavior      | External references can break                     |

> **Warning**
> Storage-layout changes are data migrations, not simple refactors.

---

### **6. Stream Contract Compatibility**

Upload and download methods are stream APIs. This must remain central in any upgrade review.

#### **6.1 Upload stream contract**

| Current behavior                                          | Compatibility meaning                           |
| --------------------------------------------------------- | ----------------------------------------------- |
| Upload methods return `Writable`                          | Must remain pipeline-compatible                 |
| Errors are delivered through writable callback semantics  | `pipeline(...)` should reject on upload failure |
| Metadata insert happens during finalization               | Upload success is stream-completion based       |
| The upload method itself does not perform I/O immediately | Stream creation is not success                  |

#### **6.2 Download stream contract**

| Current behavior                        | Compatibility meaning                                    |
| --------------------------------------- | -------------------------------------------------------- |
| Download methods return `Readable`      | Must remain pipeline-compatible                          |
| Missing file is emitted as stream error | Callers handle via `pipeline(...)` or `"error"` listener |
| Real lookup is lazy                     | Stream creation does not prove file existence            |
| Stream pushes stored chunk buffers      | Chunk documents shape stream output                      |

#### **6.3 Upgrade checklist for stream changes**

Before changing stream logic, test:

| Scenario                         | Required result                         |
| -------------------------------- | --------------------------------------- |
| upload through `pipeline(...)`   | resolves only after metadata is written |
| upload failure                   | rejects through `pipeline(...)`         |
| download through `pipeline(...)` | writes exact bytes                      |
| missing id download              | rejects through `pipeline(...)`         |
| missing filename download        | rejects through `pipeline(...)`         |
| async iteration over download    | returns exact bytes                     |
| early stream destruction         | does not crash the process              |

---

### **7. Cursor Contract Compatibility**

`find(...)` currently returns the raw cursor from `filesCollection.find(...)`.

#### **7.1 Why this is a strong compatibility point**

Users may call:

```js picker
bucket
  .find({ filename: "report.pdf" })
  .sort({ uploadDate: -1 })
  .project({ filename: 1, length: 1 })
  .limit(10)
  .toArray();
```

Any change that prevents this style is breaking.

#### **7.2 Safe additions**

| Addition                                                      | Compatibility    |
| ------------------------------------------------------------- | ---------------- |
| Add `findOne(...)` helper while keeping `find(...)` unchanged | Safe             |
| Add metadata convenience methods                              | Safe if additive |
| Add TypeScript declarations for cursor return type            | Safe if accurate |

#### **7.3 Unsafe changes**

| Change                                                         | Why unsafe                                         |
| -------------------------------------------------------------- | -------------------------------------------------- |
| Make `find(...)` return an array                               | Breaks cursor chaining                             |
| Make `find(...)` download bytes                                | Changes method purpose                             |
| Add hidden filters by default                                  | Existing metadata queries return different results |
| Clone and freeze options in a way that breaks cursor modifiers | Changes raw cursor behavior                        |

---

### **8. Provider Compatibility**

The provider path is convenience-oriented and default-shaped.

#### **8.1 Current provider behavior**

| Access path              | Current meaning                                 |
| ------------------------ | ----------------------------------------------- |
| `manager.gridfs()`       | cached default `GridFSBucket` for configured DB |
| `manager.gridfs(dbName)` | new default `GridFSBucket` for named DB         |
| `'mongo.gridfs'` binding | provider-managed default bucket accessor        |
| `'GridFSBucket'` binding | class binding                                   |

#### **8.2 Compatibility-sensitive provider changes**

| Change                                               |                                     Risk |
| ---------------------------------------------------- | ---------------------------------------: |
| Make `manager.gridfs()` require arguments            |                                 Breaking |
| Change it to return a non-bucket wrapper             |                                     High |
| Add optional bucket options parameter                | Medium; additive if old calls still work |
| Cache `manager.gridfs(dbName)` per database          |       Medium; lifecycle behavior changes |
| Change default bucket from `"fs"` in provider helper |                                 Breaking |

#### **8.3 Safer future provider expansion**

A compatible expansion would be:

```js picker
manager.gridfs(dbName, options)
```

or:

```js picker
manager.gridfs({ dbName, bucketName, chunkSize })
```

but only if current no-argument and string-argument calls keep their behavior.

---

### **9. Migration Planning for Breaking Changes**

If a future version intentionally changes behavior, document and ship a migration path.

#### **9.1 Migration plan template**

| Required item                 | Description                                                      |
| ----------------------------- | ---------------------------------------------------------------- |
| Behavior changed              | Exact before/after behavior                                      |
| Data impact                   | Whether existing `.files` or `.chunks` documents remain readable |
| Code impact                   | Which method calls need updates                                  |
| Operational impact            | Whether indexes, cleanup, or verification steps are needed       |
| Backward compatibility window | Whether old and new layouts can coexist                          |
| Rollback plan                 | How to restore previous behavior or data layout                  |

#### **9.2 Example: adding strict constructor validation**

| Migration item     | Content                                         |
| ------------------ | ----------------------------------------------- |
| Before             | invalid truthy `chunkSize` values were accepted |
| After              | only positive integers are accepted             |
| Data impact        | no existing data migration required             |
| Code impact        | callers passing invalid options must be fixed   |
| Operational impact | deployment may fail earlier during bootstrap    |
| Rollback           | remove or relax validation                      |

#### **9.3 Example: changing storage layout**

| Migration item     | Content                                                            |
| ------------------ | ------------------------------------------------------------------ |
| Before             | chunks use `{ files_id, n, data }`                                 |
| After              | hypothetical new shape                                             |
| Data impact        | existing downloads may fail unless old shape is supported          |
| Code impact        | audits, repairs, direct collection access, and indexes must change |
| Operational impact | requires data migration and verification                           |
| Rollback           | requires restoring old documents or dual-read support              |

> **Warning**
> Storage-layout changes require a data migration plan. They should not be shipped as ordinary refactors.

---

### **10. Backward-Compatible Improvement Ideas**

These are examples of changes that can be added with lower risk if implemented carefully.

#### **10.1 Add structured errors without changing messages**

```js picker
throw Object.assign(new Error(`FileNotFound: ${id}`), {
  code: "GRIDFS_FILE_NOT_FOUND",
  fileId: id
});
```

Compatibility is preserved if `err.message` remains unchanged.

#### **10.2 Add optional helper methods**

Potential additive helpers:

| Helper                     | Compatibility profile                      |
| -------------------------- | ------------------------------------------ |
| `findOne(filter, options)` | Low risk if implemented as metadata-only   |
| `exists(id)`               | Low risk if it only reads metadata         |
| `ensureIndexes()`          | Medium risk because it performs writes/DDL |
| `cleanupOrphanChunks(id)`  | Medium risk; should be explicit and opt-in |

#### **10.3 Expose generated id on convenience upload stream**

A future-compatible improvement could attach the id while preserving the stream:

```js picker
const id = new ObjectId();
const stream = this.openUploadStreamWithId(id, filename, options);
stream.id = id;
return stream;
```

This is additive only if:

* the returned object remains a `Writable`
* existing stream behavior is unchanged
* documentation clearly marks the property

#### **10.4 Add validation through a new wrapper, not the base class**

Instead of making the base class stricter, a safer additive path is:

```js picker
class StrictGridFSBucket extends GridFSBucket {
  // validate, then delegate
}
```

That avoids breaking callers who currently depend on the permissive base behavior.

---

### **11. Release Review Checklist**

Before releasing changes to `bucket.js`, answer each question.

| Question                                       | Required answer                                                         |
| ---------------------------------------------- | ----------------------------------------------------------------------- |
| Did method names or signatures change?         | If yes, document as breaking unless backward-compatible overloads exist |
| Did return types change?                       | If yes, treat as breaking                                               |
| Did stream behavior change?                    | Test upload/download pipelines and async iteration                      |
| Did stored document shapes change?             | Provide migration plan                                                  |
| Did error messages change?                     | Provide compatibility notes                                             |
| Did defaults change?                           | Treat as high-risk or breaking                                          |
| Did collection names change?                   | Treat as breaking                                                       |
| Did `find(...)` cursor behavior change?        | Treat as breaking if raw cursor chaining is affected                    |
| Did `drop()` error behavior change?            | Document clearly; existing cleanup flows may change                     |
| Did provider `gridfs()` behavior change?       | Check DI/bootstrap compatibility                                        |
| Did any new constructor side effect get added? | Document and test deployment impact                                     |

---

### **12. Test Gates for Compatibility**

A compatibility test suite should cover the current source-proven contract.

#### **12.1 Required tests**

| Test                                                        | Purpose                            |
| ----------------------------------------------------------- | ---------------------------------- |
| default constructor uses `fs.files` and `fs.chunks`         | protects default naming            |
| custom bucket uses `<name>.files` and `<name>.chunks`       | protects custom naming             |
| upload with explicit id stores matching metadata and chunks | protects identity relationship     |
| upload with generated id returns a `Writable`               | protects stream contract           |
| download by id returns exact bytes                          | protects chunk reconstruction      |
| download by name defaults to latest                         | protects revision default          |
| `revision: 0` returns oldest                                | protects nullish-vs-falsy behavior |
| delete missing id throws `FileNotFound: <id>`               | protects error contract            |
| rename missing id throws `FileNotFound: <id>`               | protects error contract            |
| `find(...)` supports cursor chaining                        | protects raw cursor passthrough    |
| `drop()` resolves even when collections are missing         | protects best-effort behavior      |

#### **12.2 Recommended regression tests**

| Test                                                           | Purpose                          |
| -------------------------------------------------------------- | -------------------------------- |
| empty upload creates metadata and no chunks                    | protects edge behavior           |
| exact chunk-size upload creates one chunk                      | protects loop boundary           |
| multi-chunk upload with final partial chunk                    | protects flush + final logic     |
| falsy metadata becomes `null`                                  | protects current normalization   |
| `revision: -2` returns second-latest                           | protects negative revision math  |
| rename does not alter `_id` or chunks                          | protects metadata-only behavior  |
| delete does not clean orphan chunks when metadata is missing   | protects current delete ordering |
| `client.db()` bootstrap path is tested in provider integration | protects scoping assumptions     |

---

### **13. Documentation Gates for Future Changes**

When behavior changes, documentation must be updated in the same release.

| Changed area                | Documentation sections to update                |
| --------------------------- | ----------------------------------------------- |
| constructor defaults        | chapters on setup, edge cases, compatibility    |
| upload stream behavior      | API reference, recipes, observability, testing  |
| download revision semantics | API reference, recipes, compatibility           |
| error messages/classes      | troubleshooting, observability, migration notes |
| cleanup behavior            | runbooks, troubleshooting, deployment gates     |
| provider behavior           | bootstrap and DI chapters                       |
| storage layout              | appendix, migration, compatibility, audits      |
| TypeScript/JSDoc shape      | type chapter and examples                       |

> **Tip**
> A source change without documentation change is a red flag for this module because its behavior is intentionally small and explicit.

---

### **14. Summary**

`GridFSBucket` is compact, but not trivial. Its compatibility contract is made of:

* public method names and return types
* stream lifecycle behavior
* two-collection storage layout
* metadata and chunk document shapes
* filename revision rules
* exact error strings
* raw cursor passthrough from `find(...)`
* best-effort `drop()` semantics
* provider default-bucket behavior

Future changes should be reviewed against those contracts, not just against unit tests. The safest upgrade path is additive: preserve the current stream and storage behavior, add helpers around it, and document any operational differences clearly.

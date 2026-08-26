# **RawMongo — GridFSBucket (`src/rawmongo/gridfs/bucket.js`) Documentation**

## **CHAPTER 15 — One-Page Contract Reference & Deployment Gates**

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter compresses the source-proven behavior of `GridFSBucket` into a fast operational reference. It is designed for code review, deployment preparation, onboarding, and incident response. Everything here is grounded in the bucket implementation itself plus the adjacent RawMongo entrypoint, `Db`, `MongoClient`, and `MongoServiceProvider` integration points.     

# **1. Contract Snapshot**

| Concern                   | Source-proven answer                                          |
| ------------------------- | ------------------------------------------------------------- |
| Public export             | `GridFSBucket` is exported from RawMongo’s main entrypoint    |
| Construction input        | The class is constructed from a `Db` instance                 |
| Default bucket name       | `"fs"`                                                        |
| Default chunk size        | `255 * 1024` bytes                                            |
| Physical storage layout   | `<bucket>.files` and `<bucket>.chunks`                        |
| Upload API shape          | Returns `Writable` streams                                    |
| Download API shape        | Returns `Readable` streams                                    |
| Metadata query API        | `find(...)` returns the raw metadata cursor                   |
| Destructive cleanup API   | `drop()` attempts both collection drops and swallows failures |
| Provider convenience path | `manager.gridfs()` constructs the default bucket shape only   |

These are the core facts to keep in mind before any deeper usage decision. `GridFSBucket` is a public class, but it stays intentionally thin and `Db`-scoped rather than globally auto-configured.   

---

# **2. Stable Behaviors You Can Rely On**

## **2.1 Storage and upload contract**

| Behavior              | What the code does                                                                               |   |       |
| --------------------- | ------------------------------------------------------------------------------------------------ | - | ----- |
| Bucket binding        | Constructor immediately binds `filesCollection` and `chunksCollection` from `db.collection(...)` |   |       |
| Generated-id upload   | `openUploadStream(...)` delegates to `openUploadStreamWithId(new ObjectId(), ...)`               |   |       |
| Explicit-id upload    | `openUploadStreamWithId(...)` uses the caller-supplied `id` for file identity                    |   |       |
| Chunk shape           | Each chunk document contains `files_id`, `n`, and BSON `Binary(data)`                            |   |       |
| Chunk numbering       | `n` starts at `0` and increments by one per written chunk                                        |   |       |
| File length           | Metadata `length` is the sum of incoming stream chunk lengths                                    |   |       |
| Metadata insert order | File metadata is inserted only in `final(...)`, after chunk writes                               |   |       |
| Stored metadata field | `metadata` becomes `options.metadata                                                             |   | null` |

The upload path is stream-first and incremental: full chunks are flushed during `write(...)`, and the metadata row is created only once the writable stream finalizes. That is the central lifecycle rule of the module. 

## **2.2 Read and selection contract**

| Behavior                  | What the code does                                                             |
| ------------------------- | ------------------------------------------------------------------------------ |
| Download by id            | Checks metadata first, then streams chunks sorted by `{ n: 1 }`                |
| Missing id download       | Emits `FileNotFound: <id>` on the returned stream                              |
| Download by filename      | Chooses one file document, then streams that file’s chunks                     |
| Default filename revision | `options.revision ?? -1`, so latest is the default                             |
| Revision ordering         | Negative revisions sort newest-first, non-negative revisions sort oldest-first |
| Metadata browse path      | `find(filter, options)` delegates directly to `filesCollection.find(...)`      |

This means byte reconstruction is metadata-gated. The bucket does not stream chunks blindly; it first resolves the file identity from metadata, then opens the chunk cursor.   

## **2.3 File-management contract**

| Behavior              | What the code does                                                                 |
| --------------------- | ---------------------------------------------------------------------------------- |
| `delete(id)`          | Deletes metadata first, throws `FileNotFound: <id>` if absent, then deletes chunks |
| `rename(id, newName)` | Updates only the metadata `filename` field                                         |
| `find(...)`           | Reads metadata only                                                                |
| `drop()`              | Calls `drop()` on both bound collections and suppresses each failure               |

These methods are short, but they define the module’s consistency profile. In particular, deletion is metadata-first and bucket drop is best-effort rather than self-verifying.  

---

# **3. Exact Visible Failure Signals**

| Error string                                         | When it appears                                                                 |
| ---------------------------------------------------- | ------------------------------------------------------------------------------- |
| `File metadata insert failed`                        | Metadata insert returned unacknowledged during upload finalization              |
| `FileNotFound: <id>`                                 | Missing metadata during download-by-id, delete, or rename                       |
| `FileNotFound: <filename>`                           | Missing filename/revision match during download-by-name                         |
| `Client must be connected before running operations` | A command reaches `MongoClient.executeCommand(...)` without an initialized pool |

These strings are useful for wrappers, operational logging, and tests because they are created explicitly in the source rather than inferred from external libraries.  

---

# **4. Behaviors the Module Does *Not* Guarantee**

| Assumption                                                         | Source reality                                                             |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Automatic index creation                                           | Not implemented in the bucket constructor                                  |
| Upload rollback on failure                                         | Not implemented; chunks can already exist before metadata insert fails     |
| Per-upload chunk-size override                                     | Not implemented; upload logic uses `this.chunkSize`                        |
| Validation of `bucketName`, `chunkSize`, `filename`, or `metadata` | Not implemented in `bucket.js`                                             |
| Session-aware upload/download/delete/rename/drop parameters        | Not exposed by bucket method signatures                                    |
| Drop confirmation                                                  | Not provided; `drop()` swallows collection-drop failures                   |
| Global bucket auto-wiring during `MongoClient.connect()`           | Not implemented; client auto-wires `Model` and `Mongo`, not `GridFSBucket` |
| Default `Db` helper such as `db.gridfs()`                          | Not implemented in `Db`                                                    |

This is the right mental model: `GridFSBucket` gives you storage workflow primitives, not policy, validation, indexing, rollback, or automatic runtime conventions. Those responsibilities belong to your wrapper layer or adjacent driver code.   

---

# **5. Which Layer Should You Use?**

| Need                                           | Best layer                                | Why                                                          |
| ---------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------ |
| Store or stream file bytes                     | `GridFSBucket`                            | Purpose-built upload/download API                            |
| Browse file metadata with sort/limit/project   | `bucket.find(...)`                        | Returns the raw metadata cursor directly                     |
| Create indexes for bucket collections          | `Db` or raw bucket collections            | Bucket does not expose index helpers                         |
| Rename the physical bucket collections         | `Db.renameCollection(...)`                | This is a database-level collection operation                |
| Verify whether bucket collections exist        | `Db.collections()`                        | Physical collection visibility belongs at the database layer |
| Get the default provider-managed bucket        | `manager.gridfs()`                        | Convenience helper for default settings                      |
| Get a custom named bucket or custom chunk size | `new GridFSBucket(manager.db(), options)` | Provider helper does not forward bucket options              |
| Solve connectivity or lifecycle problems       | `MongoClient`                             | Pooling and command execution live there                     |

This division keeps code review clean. Use the bucket for file semantics, the metadata cursor for metadata traversal, `Db` for collection-level administration, and the provider only when its default-bucket convenience exactly matches your needs.   

---

# **6. Provider and DI Quick Reference**

## **6.1 What `MongoServiceProvider` actually gives you**

| Access path              | What it returns                             |
| ------------------------ | ------------------------------------------- |
| `'mongo.gridfs'`         | `manager.gridfs()`                          |
| `'GridFSBucket'`         | The `GridFSBucket` class itself             |
| `manager.gridfs()`       | Cached default bucket for the configured DB |
| `manager.gridfs(dbName)` | New default bucket for that DB              |

## **6.2 Important limitation**

`RawMongoManager.gridfs(dbName)` constructs `new GridFSBucket(this.db(...))` and does not forward custom bucket options. So:

* it uses the bucket defaults
* it is suitable for the default `fs` bucket
* it is not a full named-bucket factory

Use the provider helper when you want the default bucket. Construct your own instance when you need a custom `bucketName` or `chunkSize`.  

---

# **7. Pre-Deploy Gates**

Use this checklist before treating a bucket integration as production-ready.

| Gate                                                          | Why it matters                                         |
| ------------------------------------------------------------- | ------------------------------------------------------ |
| Confirm the correct `Db` is being passed to the bucket        | Bucket scope is determined by `Db` plus `bucketName`   |
| Confirm the intended `bucketName` and `chunkSize`             | These are fixed at construction time                   |
| Decide whether the provider default `fs` bucket is acceptable | `manager.gridfs()` does not take custom bucket options |
| Create bucket indexes explicitly                              | The bucket does not create them                        |
| Verify upload completion with a real pipeline                 | Upload success is stream-finalization based            |
| Verify download by `_id` and by filename                      | These are different selection paths                    |
| Verify rename and delete behavior                             | Both are metadata-driven and id-based                  |
| Verify post-drop collection absence separately                | `drop()` is best-effort only                           |
| Ensure client connection happens before live operations       | `executeCommand(...)` rejects when no pool exists      |
| Define an orphan-cleanup policy                               | Upload is metadata-last and delete is metadata-first   |

Every item in this table follows directly from the bucket lifecycle and the surrounding driver boundaries. None of these checks are “nice to have” if the module is carrying important file data.   

---

# **8. Code Review Gates**

Use this table when reviewing application code that wraps or uses `GridFSBucket`.

| Review question                                                               | Why it matters                                                           |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Is the code using `openUploadStreamWithId(...)` when the id must be retained? | The convenience upload variant generates the id internally               |
| Are stream errors being handled with `pipeline(...)` or explicit listeners?   | Missing files and upload failures surface through stream error semantics |
| Is the wrapper validating its own filename/metadata policy?                   | The bucket stores values with minimal validation                         |
| Are indexes being created outside the bucket?                                 | The bucket never does this for you                                       |
| Is the app assuming `drop()` proves success?                                  | It does not                                                              |
| Is the code using `manager.gridfs()` for a custom named bucket?               | That helper only gives the default bucket shape                          |
| Is the code relying on metadata-only `find(...)` for chunk integrity?         | `find(...)` does not inspect chunks                                      |
| Is the app depending on automatic bucket wiring from `MongoClient.connect()`? | No such bucket auto-wiring exists                                        |

A good bucket integration is explicit. It makes bucket scope, identity ownership, validation, and failure handling visible in the code review diff.   

---

# **9. Incident Triage Quick Reference**

| Symptom                                        | First check                                                             | Underlying source behavior                                  |
| ---------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------- |
| `FileNotFound: <id>` on download               | Check whether the metadata document exists in `<bucket>.files`          | Download-by-id is metadata-gated                            |
| `FileNotFound: <filename>` on download-by-name | Check filename and revision ordering in metadata                        | Filename lookup uses `uploadDate` sort plus `skip(...)`     |
| Upload failed after some bytes were accepted   | Inspect for orphan chunks by `files_id`                                 | Metadata is inserted last                                   |
| Delete resolved strangely or left residue      | Compare metadata and chunk state                                        | Delete is metadata-first                                    |
| `drop()` resolved but collections still exist  | Verify collection names through `Db.collections()`                      | Drop failures are swallowed                                 |
| Commands fail with client-not-connected        | Check connection lifecycle around `MongoClient.connect()` and `close()` | Real command execution happens below the bucket             |
| App wrote into `fs.files` unexpectedly         | Check whether `manager.gridfs()` was used                               | Provider default helper constructs the default bucket shape |

This is the shortest useful runbook for a real incident: first check metadata, then chunk state, then bucket construction, then client lifecycle.    

---

# **10. Suggested Application Wrapper Contract**

The bucket source is small enough that most applications should add a thin wrapper with explicit rules.

| Wrapper rule                                                  | Reason                                                        |
| ------------------------------------------------------------- | ------------------------------------------------------------- |
| Validate `bucketName` and `chunkSize` before construction     | The bucket constructor itself is permissive                   |
| Validate `filename` and `metadata` before upload              | The bucket stores them directly                               |
| Use `openUploadStreamWithId(...)` for lifecycle-managed files | Explicit ids simplify rename, delete, and external references |
| Use `pipeline(...)` for uploads and downloads                 | It matches the bucket’s stream-based success boundary         |
| Create indexes in bootstrap code                              | The bucket does not do it                                     |
| Verify destructive cleanup separately from `drop()`           | The bucket does not confirm it                                |

This wrapper layer is where your application should express policy. `GridFSBucket` should remain the storage primitive underneath it, not the full policy surface.  

---

# **11. Closing Summary**

`GridFSBucket` is easiest to use well when you reduce it to its real, source-proven contract:

* one `Db`
* one bucket name
* two collections
* stream-based upload and download
* metadata-first reads and deletes
* raw metadata cursor access
* no hidden validation, rollback, indexing, or provider magic beyond the default convenience path

That simplicity is exactly why the class is usable in production. It is also why deployment gates, wrappers, and review checklists matter so much: the bucket does a small set of things clearly, and the rest is your application’s job.   

Reply: “Begin Chapter 16” to continue.

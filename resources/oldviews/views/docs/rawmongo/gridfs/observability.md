---
title: Observability
description: CHAPTER 11 — Observability, Monitoring & Health Checks
section: rawmongo-gridfs
docPath: 1.x/rawmongo/gridfs/observability
category: Observability
chapter: 1
sourceFile: src/rawmongo/gridfs/bucket.js
# tags: [rawmongo, admin, driver]
---

*(Production-Grade, Enterprise-Level Documentation)*

---


`GridFSBucket` is intentionally small, which makes its observability story very clear: the class itself does **not** expose custom metrics, tracing hooks, progress callbacks, or bucket-level events. What it *does* expose is a set of reliable operational boundaries you can instrument from the outside:

* upload methods return `Writable` streams
* download methods return `Readable` streams
* management methods return promises
* metadata inspection goes through `find(...)`
* raw collection handles are visible when deeper inspection is necessary

This chapter shows how to build production monitoring around those boundaries without inventing bucket behavior that the source does not provide.

---

### **1. What the Module Exposes for Observability**

#### **1.1 Built-in signals vs missing signals**

| Category                   | Available directly from `GridFSBucket`                                   | Not built into `GridFSBucket`        |
| -------------------------- | ------------------------------------------------------------------------ | ------------------------------------ |
| Upload completion          | standard `Writable` completion semantics                                 | no upload progress percentage        |
| Upload failure             | standard `Writable` error path / rejected `pipeline(...)`                | no custom retry logic                |
| Download completion        | standard `Readable` end semantics / resolved `pipeline(...)`             | no emitted byte counters             |
| Download failure           | stream `"error"` events such as `FileNotFound: ...`                      | no custom bucket-level event emitter |
| Rename/delete/drop outcome | resolved or rejected promise                                             | no result telemetry object           |
| Metadata visibility        | `find(...)` returns a raw `FindCursor`                                   | no bucket-level dashboard helpers    |
| Low-level inspection       | `filesCollection` and `chunksCollection` are visible instance properties | no built-in integrity scanner        |

#### **1.2 Operational meaning**

The module is best instrumented **around** its public methods, not **inside** them. In practice, that means:

* wrap upload/download with `pipeline(...)`
* time promise-returning methods
* derive bytes from the data you send or receive
* query metadata through `find(...)` when you need control-plane visibility
* use raw collection handles only for deeper maintenance metrics

> **Note**
> There is no bucket-specific observer hook, middleware hook, or plugin system in this file. Monitoring belongs in your application wrapper or service layer.

---

### **2. Safe Instrumentation Boundaries**

#### **2.1 The four clean boundaries**

| Boundary                                                       | What to measure                            | Why it is reliable                         |
| -------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------ |
| Before and after `pipeline(..., bucket.openUploadStream...)`   | duration, bytes attempted, success/failure | upload success is stream-lifecycle based   |
| Before and after `pipeline(bucket.openDownloadStream..., ...)` | duration, bytes delivered, success/failure | download success is stream-lifecycle based |
| Before and after `await bucket.rename/delete/drop(...)`        | duration and error rate                    | these methods return promises directly     |
| Before and after consuming `bucket.find(...)`                  | query duration, result count, failure rate | `find(...)` returns the raw cursor         |

#### **2.2 Data plane vs control plane**

```text picker
Data plane
  upload source -> optional counting transform -> GridFSBucket upload stream
  GridFSBucket download stream -> optional counting transform -> download sink

Control plane
  GridFSBucket.find(...) -> cursor consumption
  GridFSBucket.rename/delete/drop(...)
  raw files/chunks collection inspection when needed
```

This split is useful because most production dashboards need both:

* **data-plane health** for upload and download success
* **control-plane health** for metadata queries, cleanup, and audits

#### **2.3 What not to instrument as if it were a signal**

| Temptation                                                         | Why it is misleading                             |
| ------------------------------------------------------------------ | ------------------------------------------------ |
| Treating `new GridFSBucket(...)` as a readiness check              | construction performs no server I/O              |
| Treating `bucket.drop()` resolution as success                     | drop errors are swallowed                        |
| Treating `openDownloadStream(...)` creation as a successful lookup | the read path is lazy                            |
| Treating `openUploadStream(...)` creation as a successful write    | actual inserts happen later during stream writes |

> **Warning**
> The bucket is lazy in all the important places. Create-time success is not operation-time success.

---

### **3. Recommended Metrics Model**

The safest metrics are the ones you can derive from the public API without assuming hidden internals.

#### **3.1 Counter metrics**

| Metric                            | Increment when                           | Notes                                          |
| --------------------------------- | ---------------------------------------- | ---------------------------------------------- |
| `gridfs_upload_started_total`     | just before starting an upload pipeline  | counts intent                                  |
| `gridfs_upload_completed_total`   | upload pipeline resolves                 | counts successful writes                       |
| `gridfs_upload_failed_total`      | upload pipeline rejects                  | counts failed writes                           |
| `gridfs_download_started_total`   | just before starting a download pipeline | counts intent                                  |
| `gridfs_download_completed_total` | download pipeline resolves               | counts successful reads                        |
| `gridfs_download_failed_total`    | download pipeline rejects                | counts failed reads                            |
| `gridfs_rename_completed_total`   | `rename(...)` resolves                   | metadata-only success                          |
| `gridfs_rename_failed_total`      | `rename(...)` rejects                    | includes `FileNotFound`                        |
| `gridfs_delete_completed_total`   | `delete(...)` resolves                   | successful metadata-plus-chunk delete path     |
| `gridfs_delete_failed_total`      | `delete(...)` rejects                    | includes missing metadata                      |
| `gridfs_drop_attempt_total`       | before `drop()`                          | useful because success is intentionally opaque |

#### **3.2 Duration metrics**

| Metric                        | Measure around         | Why it matters                                |
| ----------------------------- | ---------------------- | --------------------------------------------- |
| `gridfs_upload_duration_ms`   | full upload pipeline   | captures chunk writes plus metadata insert    |
| `gridfs_download_duration_ms` | full download pipeline | captures metadata lookup plus chunk streaming |
| `gridfs_find_duration_ms`     | cursor consumption     | captures metadata query cost                  |
| `gridfs_rename_duration_ms`   | promise lifetime       | simple metadata update timing                 |
| `gridfs_delete_duration_ms`   | promise lifetime       | includes metadata delete and chunk delete     |

#### **3.3 Byte metrics**

| Metric                         | How to derive it                      | Notes                                          |
| ------------------------------ | ------------------------------------- | ---------------------------------------------- |
| `gridfs_upload_bytes_total`    | count bytes before the upload stream  | measures attempted upload size                 |
| `gridfs_download_bytes_total`  | count bytes after the download stream | measures delivered bytes                       |
| `gridfs_metadata_length_bytes` | read `length` from file metadata      | control-plane signal, not live transfer signal |

#### **3.4 Integrity / maintenance gauges**

| Metric                              | How to derive it                                  | Use case                                    |
| ----------------------------------- | ------------------------------------------------- | ------------------------------------------- |
| `gridfs_orphan_chunk_ids`           | compare `chunks.files_id` against `files._id`     | detect partial uploads or manual corruption |
| `gridfs_metadata_count`             | count metadata rows                               | track file population                       |
| `gridfs_chunk_count`                | count chunk rows                                  | track physical storage growth               |
| `gridfs_bucket_collections_present` | check collection names through `db.collections()` | deployment verification                     |

> **Note**
> `db.collections()` tells you whether the physical collections currently exist. Because the bucket constructor does not create collections, absence is not by itself proof of failure. It may simply mean the bucket has never been written to yet.

#### **3.5 Cardinality rules**

Metrics become noisy very quickly if you attach unstable labels.

| Good label    | Why it is safe                                        |
| ------------- | ----------------------------------------------------- |
| `bucket_name` | low-cardinality and operationally meaningful          |
| `operation`   | upload, download, rename, delete, find                |
| `result`      | success, failure                                      |
| `error_class` | `FileNotFound`, `Error`, application-defined category |

| Risky label         | Why it is risky                            |
| ------------------- | ------------------------------------------ |
| raw `fileId`        | effectively unbounded cardinality          |
| raw `filename`      | often user-driven and unbounded            |
| full error message  | may explode cardinality and leak data      |
| serialized metadata | high-cardinality and potentially sensitive |

> **Tip**
> Convert error messages like `FileNotFound: ...` into stable categories such as `FileNotFound` before emitting metrics.

---

### **4. Structured Logging Guidelines**

Metrics tell you that something is wrong. Logs tell you which operation failed and why.

#### **4.1 Fields worth logging**

| Field                       | Why it helps                                    |
| --------------------------- | ----------------------------------------------- |
| `bucketName`                | identifies the physical bucket                  |
| `operation`                 | upload, download, find, rename, delete, drop    |
| `fileId`                    | stable correlation key when you already know it |
| `filename`                  | useful when non-sensitive and validated         |
| `bytes` or `bytesAttempted` | explains workload size                          |
| `durationMs`                | performance signal                              |
| `result`                    | success or failure                              |
| `errorClass`                | keeps failure grouping consistent               |

#### **4.2 Fields to avoid logging casually**

| Field                                    | Why to avoid it                                              |
| ---------------------------------------- | ------------------------------------------------------------ |
| raw connection URLs                      | may contain credentials                                      |
| raw file bytes                           | unnecessary and unsafe                                       |
| full metadata documents                  | may contain sensitive business data                          |
| full stack traces on every expected miss | noisy, expensive, and often redundant                        |
| raw user-provided filters                | may expose internal query behavior or sensitive search terms |

#### **4.3 Example log shape**

```js picker
function logBucketEvent(event) {
  console.log(JSON.stringify({
    ts: new Date().toISOString(),
    component: "gridfs",
    ...event
  }));
}
```

Example emitted object:

```js picker
logBucketEvent({
  bucketName: "uploads",
  operation: "upload",
  fileId: "66381f3d9d5f6f4d5cdb1e72",
  filename: "report.pdf",
  bytes: 1048576,
  durationMs: 187,
  result: "success"
});
```

> **Warning**
> Treat `filename` as application data, not as a trusted filesystem path. Log it only if your application already considers it safe to store in logs.

---

### **5. Health Checks**

Health checks for `GridFSBucket` should be explicit about **what** they are verifying.

#### **5.1 Readiness vs liveness**

| Check type     | What it should mean                              | Bucket-specific guidance                                  |
| -------------- | ------------------------------------------------ | --------------------------------------------------------- |
| Liveness       | the process is alive and not deadlocked          | usually application/runtime level, not bucket-specific    |
| Readiness      | the app can perform the storage work it promises | use a bucket-aware metadata or write-path check           |
| Deep integrity | stored data is still structurally consistent     | run as a scheduled audit, not a request-path health probe |

#### **5.2 Low-impact metadata-path readiness check**

This checks that the metadata query path is functioning, without writing data.

```js picker
export async function checkBucketMetadataReadiness(bucket) {
  const startedAt = Date.now();
  const cursor = bucket
    .find({})
    .project({ _id: 1 })
    .limit(1);

  try {
    await cursor.next();

    return {
      ok: true,
      durationMs: Date.now() - startedAt
    };
  } catch (error) {
    return {
      ok: false,
      durationMs: Date.now() - startedAt,
      error: error.message
    };
  } finally {
    try {
      await cursor.close();
    } catch {
      // Ignore close errors in the health helper.
    }
  }
}
```

##### **What this proves**

* metadata cursor creation works
* cursor execution works
* the bucket can at least talk to the metadata path

##### **What this does not prove**

* uploads work
* downloads work
* chunk writes work
* cleanup works

#### **5.3 Optional write-path smoke test**

This is stronger, but it has real side effects.

```js picker
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ObjectId } from "#rawmongo";

export async function checkBucketWritePath(bucket) {
  const id = new ObjectId();
  const filename = "__gridfs_healthcheck__";

  await pipeline(
    Readable.from([Buffer.from("ok")]),
    bucket.openUploadStreamWithId(id, filename, {
      metadata: { kind: "healthcheck" }
    })
  );

  await bucket.delete(id);

  return { ok: true };
}
```

##### **What this proves**

* chunk insert path works
* metadata insert path works
* delete path works

##### **Why not to run it too often**

* it writes data
* it deletes data
* it adds operational noise
* it is much heavier than a metadata-path probe

> **Tip**
> Use a metadata-only readiness probe for frequent checks and a write-path smoke test only in controlled deployment validation or periodic synthetic monitoring.

#### **5.4 Do not use `drop()` as a health probe**

`drop()` is destructive and suppresses errors. It is the wrong tool for readiness, liveness, or synthetic monitoring.

---

### **6. Instrumented Wrapper Example**

The wrapper below keeps the bucket API intact while adding timing, byte counting, and structured events around the most important operations.

```js picker
import { Transform, Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  GridFSBucket,
  ObjectId
} from "#rawmongo";

class ByteCounter extends Transform {
  constructor() {
    super();
    this.bytes = 0;
  }

  _transform(chunk, encoding, callback) {
    if (Buffer.isBuffer(chunk)) {
      this.bytes += chunk.length;
    } else {
      this.bytes += Buffer.byteLength(String(chunk), encoding);
    }

    callback(null, chunk);
  }
}

function classifyError(error) {
  if (!error || typeof error.message !== "string") {
    return "Error";
  }

  if (error.message.startsWith("FileNotFound:")) {
    return "FileNotFound";
  }

  return error.name || "Error";
}

export class InstrumentedBucket {
  constructor(db, options = {}, emit = () => {}) {
    this.bucket = new GridFSBucket(db, options);
    this.emit = emit;
  }

  async uploadBuffer(filename, buffer, options = {}) {
    const id = new ObjectId();
    const counter = new ByteCounter();
    const startedAt = Date.now();

    this.emit({
      bucketName: this.bucket.bucketName,
      operation: "upload",
      stage: "started",
      fileId: String(id),
      filename
    });

    try {
      await pipeline(
        Readable.from([buffer]),
        counter,
        this.bucket.openUploadStreamWithId(id, filename, options)
      );

      this.emit({
        bucketName: this.bucket.bucketName,
        operation: "upload",
        stage: "completed",
        fileId: String(id),
        filename,
        bytes: counter.bytes,
        durationMs: Date.now() - startedAt
      });

      return id;
    } catch (error) {
      this.emit({
        bucketName: this.bucket.bucketName,
        operation: "upload",
        stage: "failed",
        fileId: String(id),
        filename,
        bytesAttempted: counter.bytes,
        durationMs: Date.now() - startedAt,
        errorClass: classifyError(error),
        error: error.message
      });

      throw error;
    }
  }

  async downloadToWritable(id, writable) {
    const counter = new ByteCounter();
    const startedAt = Date.now();

    this.emit({
      bucketName: this.bucket.bucketName,
      operation: "download",
      stage: "started",
      fileId: String(id)
    });

    try {
      await pipeline(
        this.bucket.openDownloadStream(id),
        counter,
        writable
      );

      this.emit({
        bucketName: this.bucket.bucketName,
        operation: "download",
        stage: "completed",
        fileId: String(id),
        bytes: counter.bytes,
        durationMs: Date.now() - startedAt
      });
    } catch (error) {
      this.emit({
        bucketName: this.bucket.bucketName,
        operation: "download",
        stage: "failed",
        fileId: String(id),
        bytesReceived: counter.bytes,
        durationMs: Date.now() - startedAt,
        errorClass: classifyError(error),
        error: error.message
      });

      throw error;
    }
  }

  async rename(id, newName) {
    const startedAt = Date.now();

    try {
      await this.bucket.rename(id, newName);

      this.emit({
        bucketName: this.bucket.bucketName,
        operation: "rename",
        stage: "completed",
        fileId: String(id),
        newName,
        durationMs: Date.now() - startedAt
      });
    } catch (error) {
      this.emit({
        bucketName: this.bucket.bucketName,
        operation: "rename",
        stage: "failed",
        fileId: String(id),
        newName,
        durationMs: Date.now() - startedAt,
        errorClass: classifyError(error),
        error: error.message
      });

      throw error;
    }
  }

  async delete(id) {
    const startedAt = Date.now();

    try {
      await this.bucket.delete(id);

      this.emit({
        bucketName: this.bucket.bucketName,
        operation: "delete",
        stage: "completed",
        fileId: String(id),
        durationMs: Date.now() - startedAt
      });
    } catch (error) {
      this.emit({
        bucketName: this.bucket.bucketName,
        operation: "delete",
        stage: "failed",
        fileId: String(id),
        durationMs: Date.now() - startedAt,
        errorClass: classifyError(error),
        error: error.message
      });

      throw error;
    }
  }
}
```

#### **6.1 Why this wrapper is safe**

| Choice                                   | Why it fits the source                                 |
| ---------------------------------------- | ------------------------------------------------------ |
| Uses `pipeline(...)`                     | aligns with the bucket’s stream-based success boundary |
| Counts bytes outside the bucket stream   | does not assume internal progress hooks                |
| Times promise-returning methods directly | matches the actual public API                          |
| Leaves raw bucket methods intact         | no rewriting of chunk logic                            |
| Classifies errors without rewriting them | preserves source behavior while making metrics safer   |

---

### **7. Monitoring `find(...)` Safely**

Because `find(...)` returns a raw `FindCursor`, metadata-query monitoring should time **cursor consumption**, not cursor creation.

#### **7.1 Example helper**

```js picker
export async function timedMetadataQuery(bucket, filter = {}, options = {}) {
  const startedAt = Date.now();
  const cursor = bucket.find(filter, options);

  try {
    const docs = await cursor.toArray();

    return {
      ok: true,
      count: docs.length,
      durationMs: Date.now() - startedAt,
      docs
    };
  } catch (error) {
    return {
      ok: false,
      count: 0,
      durationMs: Date.now() - startedAt,
      error: error.message
    };
  } finally {
    try {
      await cursor.close();
    } catch {
      // ignore close issues in the monitoring helper
    }
  }
}
```

#### **7.2 What to watch**

| Signal                      | Likely meaning                                                         |
| --------------------------- | ---------------------------------------------------------------------- |
| rising `find(...)` duration | metadata-path pressure, broader database pressure, or poor query shape |
| large result counts         | missing limits/projections in application code                         |
| repeated query failures     | connectivity, auth, or malformed query/filter usage                    |

> **Tip**
> Prefer projected, bounded metadata queries in operational paths. Save unbounded `toArray()` calls for controlled tooling.

---

### **8. Alertable Conditions**

The exact thresholds depend on your workload, but the class semantics point to a small number of genuinely meaningful alerts.

#### **8.1 Recommended alert table**

| Condition                                      | Why it matters                                                   | First check                                                  |
| ---------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------ |
| sustained upload failure rate                  | may indicate database write problems or invalid calling patterns | recent upload errors, especially metadata insert failures    |
| sustained download failure rate                | may indicate storage path issues or a routing bug                | distinguish `FileNotFound` from other errors                 |
| spike in `FileNotFound` for id-based downloads | often signals id-routing issues or missing metadata              | verify the file metadata row exists                          |
| orphan chunk count above zero                  | partial uploads or manual corruption are accumulating            | audit `chunks.files_id` vs `files._id`                       |
| delete failures increasing                     | caller may be deleting already-missing metadata rows             | inspect file lifecycle assumptions                           |
| metadata query latency spike                   | control-plane pressure or unbounded queries                      | inspect `find(...)` call sites for missing `limit`/`project` |

#### **8.2 Distinguish expected misses from real failures**

Not every `FileNotFound` is an outage. For example:

* a user may request an old file id that no longer exists
* a migration or cutover layer may be routing imperfectly
* a filename lookup may legitimately have no matching revision

That is why metrics should separate:

* `FileNotFound`
* generic bucket/driver failures
* application validation failures

---

### **9. Production Acceptance Checklist**

Use this checklist before treating a bucket integration as production-ready.

| Check                                                                     | Why it matters                                  |
| ------------------------------------------------------------------------- | ----------------------------------------------- |
| Upload success is measured at pipeline completion, not stream creation    | matches the real write boundary                 |
| Download success is measured at pipeline completion, not stream creation  | matches the real read boundary                  |
| Logs include `bucketName`, operation, duration, and stable error category | supports incident response                      |
| Metrics avoid `fileId` and `filename` as high-cardinality labels          | protects telemetry quality                      |
| Readiness checks do not use `drop()`                                      | avoids destructive and misleading probes        |
| A low-impact metadata-path health check exists                            | verifies control-plane availability             |
| A controlled write-path smoke test exists                                 | verifies end-to-end bucket behavior when needed |
| Orphan-chunk auditing is scheduled or available on demand                 | detects partial upload residue                  |
| Application wrappers sanitize what they log                               | protects metadata and credentials               |

---

### **10. Summary**

`GridFSBucket` does not try to be its own observability framework. That is a strength, not a weakness, because the correct instrumentation points are clear:

* time uploads and downloads at the pipeline boundary
* time `rename`, `delete`, and `drop` at the promise boundary
* time `find(...)` at cursor-consumption time
* count bytes outside the bucket streams
* use metadata inspection and raw collections for deeper health signals
* never confuse lazy object creation with successful I/O

That approach gives you production-grade monitoring without depending on internals the source never promised.
---
id: "rawmongo-gridfs-buckets-and-collections"
title: "Buckets and Collections"
description: "Buckets and Collections module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "driver"
group: "gridfs"
pageType: "module"
layer: "driver"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Buckets and Collections

Buckets and Collections module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Native Driver  
> **Section:** GridFS  
> **Layer:** native MongoDB driver  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The native driver exposes MongoClient, Db, Collection, cursors, sessions, change streams, GridFS, topology, pooling, authentication, TLS, and OP_MSG. It is the correct layer when the application needs direct MongoDB control rather than model-oriented conventions.

Within that architecture, **Buckets and Collections** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about buckets and collections. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { GridFSBucket, AbstractCursor, Admin, AggregationCursor, AuditTrail, AuthMechanismRegistry } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `gridfs/bucket.js` and is included to show the current contract shape without inventing an API.

````js
/**
 * Production GridFS implementation with bounded batching, cancellation,
 * integrity verification, incomplete-upload recovery, and proper stream
 * backpressure. Existing method names and return types remain stable.
 */
export class GridFSBucket {
  constructor(db, options = {}) {
    if (!db || typeof db.collection !== 'function') throw new TypeError('GridFSBucket requires a Db instance.');
    this.db = db;
    this.bucketName = options.bucketName || 'fs';
    this.chunkSize = Math.max(1024, Number(options.chunkSize || DEFAULT_CHUNK_SIZE) | 0);
    this.filesCollection = db.collection(`${this.bucketName}.files`);
    this.chunksCollection = db.collection(`${this.bucketName}.chunks`);
    this._indexesEnsured = false;
    this._indexPromise = null;
    this.ensureIndexesOnWrite = options.ensureIndexesOnWrite !== false;
    this.options = {
      uploadBatchSize: Math.max(1, Number(options.uploadBatchSize || 8) | 0),
      uploadBatchBytes: Math.max(
        this.chunkSize,
        Number(options.uploadBatchBytes || db.client?.options?.gridFSMaxBatchBytes || 8 * 1024 * 1024) | 0,
      ),
      trackIncompleteUploads: options.trackIncompleteUploads !== false,
      verifyDownloads: options.verifyDownloads !== false,
      ...options,
    };
  }

  _emit(event, payload = {}) {
    this.db?.client?.emit?.(event, { bucket: this.bucketName, ...payload });
  }

  async ensureIndexes() {
    if (this._indexesEnsured) return true;
    if (this._indexPromise) return this._indexPromise;
    this._indexPromise = (async () => {
      await this.filesCollection.createIndex({ filename: 1, uploadDate: 1 }, { name: 'filename_1_uploadDate_1' });
      await this.filesCollection.createIndex({ uploadStatus: 1, uploadStartedAt: 1 }, { name: 'uploadStatus_1_uploadStartedAt_1', sparse: true });
      await this.chunksCollection.createIndex({ files_id: 1, n: 1 }, { unique: true, name: 'files_id_1_n_1' });
      this._indexesEnsured = true;
      return true;
    })().finally(() => { this._indexPromise = null; });
    return this._indexPromise;
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `GridFSBucket`, `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection`, `CommandDescriptor`, `CommandDescriptorRegistry`, `Connection`, `ConnectionPool`, `Db`, `Deadline`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- Public entrypoint and cleanup contracts remain explicit.
- Topology capabilities are verified rather than inferred from profile names.
- Queues, byte buffers, registries, cursors, and background work remain bounded in production profiles.

## Failure and delivery semantics

Reads, metadata operations, and local compilation can still fail because of cancellation, deadlines, selection, checkout, network, server, decode, validation, configuration, or policy errors. Preserve the RawMongo error code, phase, topology evidence, and cause when translating errors at an application boundary.

## Production considerations

- Set explicit deadlines and propagate `AbortSignal` where the public API accepts it.
- Bound pool, queue, in-flight request, message, cursor, cache, registry, and diagnostic capacities.
- Redact credentials, URIs, commands, protected fields, and tenant-sensitive values before logs or diagnostics leave the process.
- Keep discovery, manifest compilation, source scanning, and file I/O out of request hot paths.
- Close owned clients, sessions, cursors, streams, workers, Studio servers, and change streams during graceful teardown.

## Source-derived operational names

- **Events:** `file`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:gridfs/bucket.js` | `GridFSBucket` | `c522925d8fdc` |
| `rawmongo:public/gridfs.js` | `GridFSBucket` | `b18896bae54d` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |
| `rawmongo:database/migrations/20260804000000_upgrade_rawmongo_enterprise_control_plane.js` | `UpgradeRawMongoEnterpriseControlPlane` | `dc6c700751a9` |

## Related pages

- [GridFS Overview](/docs/1.x/rawmongo/gridfs)
- [Upload Streams](/docs/1.x/rawmongo/gridfs/upload-streams)

---
id: "rawmongo-cookbook-streams-files-upload-and-download-a-file"
title: "Upload and download a file"
description: "Complete Upload and download a file through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "cookbook"
group: "cookbook-streams"
pageType: "how-to"
layer: "cookbook"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Upload and download a file

Complete Upload and download a file through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Cookbook  
> **Section:** Change Stream & GridFS Recipes  
> **Layer:** cookbook  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Cookbook pages solve one bounded task. Each recipe declares the layer, profile, topology, ownership, cleanup, expected result, and failure behavior so it can be copied without silently weakening correctness.

Within that architecture, **Upload and download a file** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about upload and download a file. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { ChangeStream, isResumableChangeStreamError, GridFSBucket, SchemaGenerator, collection, connection } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer B — Core Mongo Driver

**Topology gate:** Live MongoDB deployment; standalone or better unless the deployment policy says otherwise.

The complete example is installed at `resources/docs/rawmongo/examples/041-gridfs-download/index.js`.

```js
'use strict';

import { once } from 'node:events';
import { assert, isMain, print, withLiveClient } from '../_shared.mjs';
import { GridFSBucket } from '#rawmongo';

export async function main() {
  return withLiveClient(async (client, db) => {
    const bucket = new GridFSBucket(db, { bucketName: 'cookbook_files' });
const upload = bucket.openUploadStream('download.txt');
upload.end('download-body');
await once(upload, 'finish');
const download = bucket.openDownloadStream(upload.id);
const chunks = [];
for await (const chunk of download) chunks.push(chunk);
const body = Buffer.concat(chunks).toString('utf8');
assert.equal(body, 'download-body');
print('gridfs-download', { id: String(upload.id), body });
  }, { label: "gridfs-download", topology: "standalone-or-better" });
}

if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `ChangeStream`, `isResumableChangeStreamError`, `GridFSBucket`, `SchemaGenerator`, `collection`, `connection`, `database`, `define`, `id`, `name`, `renderSchemaSource`, `MongoClient`.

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
- Relevant source-read environment keys: `MONGO_SCHEMA_PATH`.

## Source-derived operational names

- **Errors:** `RAWMONGO_SCHEMA_NAME_REQUIRED`
- **Events:** `change`, `checkpointError`, `close`, `error`, `file`, `init`, `invalidate`, `resume`, `resumeAttempt`, `resumeTokenChanged`, `streamError`

## Testing

```bash
node --check resources/docs/rawmongo/examples/041-gridfs-download/index.js
node resources/docs/rawmongo/examples/041-gridfs-download/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:driver/change_stream.js` | `ChangeStream`, `isResumableChangeStreamError` | `34c7cb632d72` |
| `rawmongo:gridfs/bucket.js` | `GridFSBucket` | `c522925d8fdc` |
| `rawmongo:generation/SchemaGenerator.js` | `SchemaGenerator`, `collection`, `connection`, `database`, `define`, `id`, `name`, `renderSchemaSource` | `2a6f012adc67` |
| `rawmongo:driver/client.js` | `MongoClient` | `d3c529ada2e5` |

## Related pages

- [Persist checkpoints](/docs/1.x/rawmongo/cookbook/streams-files/persist-checkpoints)
- [Recover an interrupted upload](/docs/1.x/rawmongo/cookbook/streams-files/recover-an-interrupted-upload)

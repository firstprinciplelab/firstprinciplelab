---
id: "rawmongo-schema-diff-desired-and-actual-state"
title: "Diff Desired and Actual State"
description: "Diff Desired and Actual State module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "schema"
group: "schema"
pageType: "module"
layer: "schema"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/migrations"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Diff Desired and Actual State

Diff Desired and Actual State module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Schema & Migrations  
> **Section:** Schema & Blueprint  
> **Layer:** schema evolution and migrations  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

Schema and migration tooling treats database evolution as desired state plus controlled execution. Plans, checksums, leases, fencing, manifests, deployment barriers, online phases, and durable backfills prevent unsafe concurrent or partially applied changes.

Within that architecture, **Diff Desired and Actual State** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about diff desired and actual state. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Blueprint, Schema, SchemaManager, normalizeIndexSpec, RawMongoSchemaDefinition, SchemaLoader } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer F — Data Studio

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/092-schema-drift-and-index-coverage/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { SchemaDriftAnalyzer, IndexCoverageAnalyzer } from '#rawmongo/studio';

export async function main() {
  const drift = new SchemaDriftAnalyzer().analyze(
    {
      collection: 'users',
      indexes: [{ key: { tenant_id: 1, email: 1 }, options: { name: 'tenant_email' } }],
    },
    { collection: 'users', exists: true, indexes: [] },
  );
  const coverage = new IndexCoverageAnalyzer().analyze({
    id: 'users',
    tenancy: { required: true, field: 'tenant_id' },
    indexes: [],
    relations: {},
  });
  assert.equal(drift.changes.some((change) => change.type === 'createIndex'), true);
  assert.equal(coverage.ok, false);
  print('schema-drift-and-index-coverage', { drift, coverage });
}

if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `Blueprint`, `Schema`, `SchemaManager`, `normalizeIndexSpec`, `RawMongoSchemaDefinition`, `SchemaLoader`, `SchemaSynchronizer`, `applyCollectionOptions`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- Schema and operational changes must be planned, bounded, observable, and verifiable before compatibility is removed.
- Leases and fencing protect ownership; stale workers must not advance durable state.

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

- **Errors:** `RAWMONGO_SCHEMA_BLUEPRINT_INVALID`, `RAWMONGO_SCHEMA_COLLECTION_MISMATCH`, `RAWMONGO_SCHEMA_DEFINITION_REQUIRED`, `RAWMONGO_SCHEMA_DEPTH_LIMIT`, `RAWMONGO_SCHEMA_DESTRUCTIVE_FLAG_REQUIRED`, `RAWMONGO_SCHEMA_DISCOVERY_FAILED`, `RAWMONGO_SCHEMA_DUPLICATE_COLLECTION`, `RAWMONGO_SCHEMA_DUPLICATE_ID`, `RAWMONGO_SCHEMA_DUPLICATE_INDEX`, `RAWMONGO_SCHEMA_ERROR`, `RAWMONGO_SCHEMA_EXPORT_INVALID`, `RAWMONGO_SCHEMA_FILE_LIMIT`, `RAWMONGO_SCHEMA_FILE_TOO_LARGE`, `RAWMONGO_SCHEMA_FORCE_REQUIRED`, `RAWMONGO_SCHEMA_IDENTIFIER_INVALID`, `RAWMONGO_SCHEMA_IMPORT_FAILED`, `RAWMONGO_SCHEMA_INDEXES_INVALID`, `RAWMONGO_SCHEMA_INVALID`, `RAWMONGO_SCHEMA_NOT_FOUND`, `RAWMONGO_SCHEMA_OPTIONS_INVALID`, `RAWMONGO_SCHEMA_PATH_INVALID`, `RAWMONGO_SCHEMA_RECREATE_REQUIRED`, `RAWMONGO_SCHEMA_REFERENCE_INVALID`, `RAWMONGO_SCHEMA_REFERENCE_REQUIRED`

## Testing

```bash
node --check resources/docs/rawmongo/examples/092-schema-drift-and-index-coverage/index.js
node resources/docs/rawmongo/examples/092-schema-drift-and-index-coverage/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:migration/schema.js` | `Blueprint`, `Schema`, `SchemaManager`, `normalizeIndexSpec` | `27fbecf6334d` |
| `rawmongo:schema/index.js` | `RawMongoSchemaDefinition`, `SchemaLoader`, `SchemaSynchronizer`, `applyCollectionOptions` | `d5e1e65e1df5` |
| `rawmongo:schema/SchemaSynchronizer.js` | `SchemaSynchronizer` | `4da496eb3534` |
| `rawmongo:schema/SchemaLoader.js` | `RawMongoSchemaDefinition`, `SchemaLoader`, `applyCollectionOptions` | `6548235364e1` |

## Related pages

- [Inspect Current State](/docs/1.x/rawmongo/schema/inspect-current-state)
- [Synchronize Safely](/docs/1.x/rawmongo/schema/synchronize-safely)

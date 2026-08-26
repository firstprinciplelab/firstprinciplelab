---
id: "rawmongo-migrator"
title: "Migrator Overview"
description: "Migrator Overview module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "schema"
group: "migrator"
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
# Migrator Overview

Migrator Overview module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Schema & Migrations  
> **Section:** Migrator  
> **Layer:** schema evolution and migrations  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

Schema and migration tooling treats database evolution as desired state plus controlled execution. Plans, checksums, leases, fencing, manifests, deployment barriers, online phases, and durable backfills prevent unsafe concurrent or partially applied changes.

Within that architecture, **Migrator Overview** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about migrator overview. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { MigrationLease, Migrator, $, MigrationGenerator, inferMigrationTarget, renderMigrationSource } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer E — Schema and Migration Tooling

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/080-running-migrations/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { Migrator } from '#rawmongo/migrations';

export async function main() {
    assert.equal(typeof Migrator.prototype.run, "function");
assert.equal(typeof Migrator.prototype.status, "function");
assert.equal(typeof Migrator.prototype.rollback, "function");
assert.equal(typeof Migrator.prototype.refresh, "function");
print("running-migrations", { methods: ['run', 'status', 'rollback', 'refresh', 'reset', 'validateChecksums'], lock: 'MigrationLease' });
  }

  if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `MigrationLease`, `Migrator`, `$`, `MigrationGenerator`, `inferMigrationTarget`, `renderMigrationSource`, `SchemaGenerator`, `collection`, `connection`, `database`, `define`, `id`, `name`, `renderSchemaSource`, `Blueprint`, `DeploymentCompatibilityBarrier`, `DurableBackfillJob`, `GenerationCoordinator`.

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
- Relevant source-read environment keys: `MONGO_MIGRATIONS_PATH`, `MONGO_SCHEMA_PATH`.

## Source-derived operational names

- **Errors:** `RAWMONGO_MIGRATION_NAME_INVALID`, `RAWMONGO_MIGRATION_NAME_REQUIRED`, `RAWMONGO_MIGRATION_SCHEMA_TARGET_MISMATCH`, `RAWMONGO_MIGRATION_TARGET_CONFLICT`, `RAWMONGO_MIGRATION_TARGET_INVALID`, `RAWMONGO_SCHEMA_NAME_REQUIRED`

## Testing

```bash
node --check resources/docs/rawmongo/examples/080-running-migrations/index.js
node resources/docs/rawmongo/examples/080-running-migrations/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:migration/migrator.js` | `MigrationLease`, `Migrator` | `64f787cd42bd` |
| `rawmongo:generation/MigrationGenerator.js` | `$`, `MigrationGenerator`, `inferMigrationTarget`, `renderMigrationSource` | `a00e17998d2c` |
| `rawmongo:generation/SchemaGenerator.js` | `SchemaGenerator`, `collection`, `connection`, `database`, `define`, `id`, `name`, `renderSchemaSource` | `2a6f012adc67` |
| `rawmongo:public/migrations.js` | `Blueprint`, `DeploymentCompatibilityBarrier`, `DurableBackfillJob`, `GenerationCoordinator`, `MigrationGenerator`, `MigrationLease`, `MigrationNameAllocator`, `Migrator` | `3c5d839948f4` |

## Related pages

- [Schema Validation](/docs/1.x/rawmongo/schema/definitions/schema-validation)
- [Migration Discovery](/docs/1.x/rawmongo/migrator/migration-discovery)

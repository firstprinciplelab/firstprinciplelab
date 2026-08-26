---
id: "rawmongo-migrator-batches"
title: "Batches"
description: "Batches module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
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
# Batches

Batches module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Schema & Migrations  
> **Section:** Migrator  
> **Layer:** schema evolution and migrations  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

Schema and migration tooling treats database evolution as desired state plus controlled execution. Plans, checksums, leases, fencing, manifests, deployment barriers, online phases, and durable backfills prevent unsafe concurrent or partially applied changes.

Within that architecture, **Batches** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about batches. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { MigrationLease, Migrator, $, MigrationGenerator, inferMigrationTarget, renderMigrationSource } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `migration/migrator.js` and is included to show the current contract shape without inventing an API.

````js
return Exported;
  }

  async currentBatch() { return (await this.repo().find({}).sort({ batch: -1 }).limit(1).toArray())[0]?.batch || 0; }
  async nextBatch() { return (await this.currentBatch()) + 1; }

  async batchesToRollback(steps) {
    const rows = await this.repo().find({}).project({ batch: 1 }).sort({ batch: -1 }).toArray();
    const output = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.batch)) continue;
      seen.add(row.batch);
      output.push(row.batch);
      if (output.length >= steps) break;
    }
    return output;
  }

  async acquireLock(options = {}) {
    const ttlMS = Math.max(1000, Number(options.lockTtlMS ?? options.lockTtlMs ?? 60_000));
    const waitMS = Math.max(0, Number(options.lockWaitMS ?? options.lockWaitMs ?? 0));
    const retryMS = Math.max(10, Number(options.lockRetryMS ?? options.lockRetryMs ?? 250));
    const owner = options.lockOwner || `${process.pid}:${randomUUID()}`;
    const deadline = Deadline.from({ timeoutMS: waitMS, signal: options.signal });

    for (;;) {
      const timestamp = now();
      try {
        const document = await this.lockRepo().findOneAndUpdate(
          {
            name: this.lockName,
            $or: [
              { expires_at: { $lte: timestamp } },
              { expires_at: null },
              { owner },
            ],
          },
          {
            $set: {
              name: this.lockName,
              owner,
              expires_at: new Date(Date.now() + ttlMS),
              heartbeat_at: timestamp,
````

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

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:migration/migrator.js` | `MigrationLease`, `Migrator` | `64f787cd42bd` |
| `rawmongo:generation/MigrationGenerator.js` | `$`, `MigrationGenerator`, `inferMigrationTarget`, `renderMigrationSource` | `a00e17998d2c` |
| `rawmongo:generation/SchemaGenerator.js` | `SchemaGenerator`, `collection`, `connection`, `database`, `define`, `id`, `name`, `renderSchemaSource` | `2a6f012adc67` |
| `rawmongo:public/migrations.js` | `Blueprint`, `DeploymentCompatibilityBarrier`, `DurableBackfillJob`, `GenerationCoordinator`, `MigrationGenerator`, `MigrationLease`, `MigrationNameAllocator`, `Migrator` | `3c5d839948f4` |

## Related pages

- [Applied Migration Records](/docs/1.x/rawmongo/migrator/applied-migration-records)
- [Rollback, Reset, and Refresh](/docs/1.x/rawmongo/migrator/rollback-reset-and-refresh)

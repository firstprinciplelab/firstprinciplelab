---
id: "rawmongo-migrator-applied-migration-records"
title: "Applied Migration Records"
description: "Applied Migration Records module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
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
# Applied Migration Records

Applied Migration Records module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Schema & Migrations  
> **Section:** Migrator  
> **Layer:** schema evolution and migrations  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

Schema and migration tooling treats database evolution as desired state plus controlled execution. Plans, checksums, leases, fencing, manifests, deployment barriers, online phases, and durable backfills prevent unsafe concurrent or partially applied changes.

Within that architecture, **Applied Migration Records** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about applied migration records. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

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
}

  async validateChecksums(options = {}) {
    const status = await this.status();
    const changed = status.filter((entry) => entry.checksumChanged);
    if (changed.length && options.throw !== false) {
      throw new RawMongoMigrationError('One or more applied migration files have changed.', {
        phase: 'migrationChecksum', details: { changed },
      });
    }
    return { ok: changed.length === 0, changed };
  }

  async latestJournalStates() {
    const rows = await this.journalRepo().find({}).sort({ updated_at: -1 }).toArray();
    const output = new Map();
    for (const row of rows) if (!output.has(row.migration)) output.set(row.migration, row);
    return output;
  }

  async ensureRepoExists() {
    const tasks = [
      this.repo().createIndex({ migration: 1 }, { unique: true, name: 'migration_unique' }),
      this.repo().createIndex({ batch: 1 }, { name: 'migration_batch' }),
      this.journalRepo().createIndex({ migration: 1, updated_at: -1 }, { name: 'migration_journal_timeline' }),
      this.journalRepo().createIndex({ execution_id: 1 }, { unique: true, name: 'migration_journal_execution' }),
      this.journalRepo().createIndex({ state: 1, updated_at: 1 }, { name: 'migration_journal_state' }),
      this.onlineRepo().createIndex({ migration_id: 1 }, { unique: true, name: 'migration_online_identity' }),
      this.onlineRepo().createIndex({ state: 1, updated_at: -1 }, { name: 'migration_online_state' }),
      this.backfillRepo().createIndex({ backfill_id: 1 }, { unique: true, name: 'migration_backfill_identity' }),
      this.backfillRepo().createIndex({ state: 1, updated_at: -1 }, { name: 'migration_backfill_state' }),
      this.lockRepo().createIndex({ name: 1 }, { unique: true, name: 'migration_lock_name' }),
      this.lockRepo().createIndex({ expires_at: 1 }, { name: 'migration_lock_expiry' }),
    ];
    await Promise.all(tasks.map((task) => Promise.resolve(task).catch(() => {})));
  }

  async ran() { return new Set((await this.repo().find({}).project({ migration: 1 }).toArray()).map((row) => row.migration)); }
  async ranDetailed() { return new Map((await this.repo().find({}).toArray()).map((row) => [row.migration, row])); }

    async files() {
    if (!(await existsDirectory(this.migrationsPath))) {
      await mkdir(this.migrationsPath, { recursive: true });
    }
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `MigrationLease`, `Migrator`, `$`, `MigrationGenerator`, `inferMigrationTarget`, `renderMigrationSource`, `SchemaGenerator`, `collection`, `connection`, `database`, `define`, `id`, `name`, `renderSchemaSource`, `Blueprint`, `DeploymentCompatibilityBarrier`, `DurableBackfillJob`, `GenerationCoordinator`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- Schema and operational changes must be planned, bounded, observable, and verifiable before compatibility is removed.
- Leases and fencing protect ownership; stale workers must not advance durable state.

## Failure and delivery semantics

| State | Meaning for application recovery |
| --- | --- |
| `notAdmitted` | RawMongo did not admit the operation to the connection write path. |
| `queued` | The operation entered an outbound queue but was not yet confirmed written. |
| `written` | Bytes were written to the transport; server execution may still be unknown. |
| `possiblyExecuted` | RawMongo has evidence that execution may have occurred. |
| `serverRejected` | MongoDB returned a rejection rather than an acknowledgement. |
| `acknowledged` | MongoDB acknowledged the operation; the database command must not be replayed because later application work failed. |
| `outcomeUnknown` | RawMongo cannot determine the final database outcome; recovery requires idempotency or reconciliation. |

For `possiblyExecuted` or `outcomeUnknown`, recover through idempotency, reconciliation, a durable operation record, or a domain-specific lookup. Do not translate uncertainty into an automatic duplicate write.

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

- [`up` and `down`](/docs/1.x/rawmongo/migrator/up-and-down)
- [Batches](/docs/1.x/rawmongo/migrator/batches)

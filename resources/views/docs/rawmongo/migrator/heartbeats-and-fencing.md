---
id: "rawmongo-migrator-heartbeats-and-fencing"
title: "Heartbeats and Fencing"
description: "Heartbeats and Fencing module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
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
# Heartbeats and Fencing

Heartbeats and Fencing module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Schema & Migrations  
> **Section:** Migrator  
> **Layer:** schema evolution and migrations  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

Schema and migration tooling treats database evolution as desired state plus controlled execution. Plans, checksums, leases, fencing, manifests, deployment barriers, online phases, and durable backfills prevent unsafe concurrent or partially applied changes.

Within that architecture, **Heartbeats and Fencing** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about heartbeats and fencing. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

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

/**
 * Crash-visible, lease-protected RawMongo migration runner.
 * Existing constructor and run/rollback/status behavior remain compatible.
 */
export class Migrator {
  constructor(client = null, options = {}) {
    this.client = client || options.client || Mongo.client?.() || null;
    this.options = { ...(options || {}) };
    this.dbName = options.dbName || options.database || 'test';
    this.migrationsPath = path.resolve(options.path || './database/migrations');
    this.repository = options.repository || 'migrations';
    this.journalCollection = options.journalCollection || 'migration_journal';
    this.lockCollection = options.lockCollection || 'migration_locks';
    this.onlineCollection = options.onlineCollection || 'migration_online_state';
    this.backfillCollection = options.backfillCollection || 'migration_backfills';
    this.lockName = options.lockName || 'default';
    this.logger = options.logger || console;
    this.schema = options.schema instanceof SchemaManager
      ? options.schema
      : new SchemaManager(options.db || this.client, {
          dbName: this.dbName,
          profile: options.profile || this.client?.options?.profile || 'compat',
          logger: this.logger,
        });
  }

  database() {
    if (this.options.db?.collection) return this.options.db;
    if (this.client?.databaseName && typeof this.client.collection === 'function') return this.client;
    if (this.client && typeof this.client.db === 'function') return this.client.db(this.dbName);
    if (typeof Mongo.rawDb === 'function') return Mongo.rawDb(this.dbName);
    throw new RawMongoMigrationError('Migrator requires a RawMongo client or Db instance.', {
      phase: 'migrationResolveDatabase', details: { dbName: this.dbName },
    });
  }

  collection(name) { return this.database().collection(name); }
  repo() { return this.collection(this.repository); }
  journalRepo() { return this.collection(this.journalCollection); }
  lockRepo() { return this.collection(this.lockCollection); }
  onlineRepo() { return this.collection(this.onlineCollection); }
  backfillRepo() { return this.collection(this.backfillCollection); }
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

- [MigrationLease](/docs/1.x/rawmongo/migrator/migration-lease)
- [Stale Lock Takeover](/docs/1.x/rawmongo/migrator/stale-lock-takeover)

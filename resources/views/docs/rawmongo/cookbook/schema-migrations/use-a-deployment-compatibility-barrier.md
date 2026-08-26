---
id: "rawmongo-cookbook-schema-migrations-use-a-deployment-compatibility-barrier"
title: "Use a deployment compatibility barrier"
description: "Complete Use a deployment compatibility barrier through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "cookbook"
group: "cookbook-schema"
pageType: "how-to"
layer: "cookbook"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/migrations"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Use a deployment compatibility barrier

Complete Use a deployment compatibility barrier through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Cookbook  
> **Section:** Schema & Migration Recipes  
> **Layer:** cookbook  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Cookbook pages solve one bounded task. Each recipe declares the layer, profile, topology, ownership, cleanup, expected result, and failure behavior so it can be copied without silently weakening correctness.

Within that architecture, **Use a deployment compatibility barrier** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about use a deployment compatibility barrier. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Blueprint, Schema, SchemaManager, normalizeIndexSpec, MigrationLease, Migrator } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `migration/schema.js` and is included to show the current contract shape without inventing an API.

````js
collection: collectionName,
      create: Object.freeze(create),
      unchanged: Object.freeze(unchanged),
      rebuildRequired: Object.freeze(rebuildRequired),
      changed: Object.freeze(rebuildRequired), // v1 compatibility alias
      dropCandidate: Object.freeze(dropCandidate),
      drop: Object.freeze(dropCandidate), // v1 compatibility alias
      unsafe: Object.freeze(unsafe),
      unsupported: Object.freeze([]),
    });
  }

  async syncIndexes(collectionName, callbackOrBlueprint, options = {}) {
    const plan = await this.diff(collectionName, callbackOrBlueprint, options);
    const productionSafe = (options.profile || this.profile) !== 'compat';
    const dryRun = options.dryRun === true || (productionSafe && options.apply !== true);
    if (dryRun) return { dryRun: true, applied: [], ...plan };

    const collection = this.collection(collectionName, options);
    const applied = [];

    for (const entry of plan.rebuildRequired) {
      const allowed = options.rebuildChanged === true || options.dropChanged === true;
      if (!allowed) continue;
      authorizeDestructiveSchemaOperation(
        this,
        'rebuildIndex',
        `${resolveDbName({ ...this.options, ...options })}.${collectionName}.${entry.existing.name}`,
        options,
      );
      await collection.dropIndex(entry.existing.name, commandOptions(options));
      await collection.createIndex(entry.desired.key, entry.desired.options);
      applied.push({ action: 'rebuild', index: entry.desired.options.name });
    }

    for (const specification of plan.create) {
      await collection.createIndex(specification.key, specification.options);
      applied.push({ action: 'create', index: specification.options.name });
    }

    if (options.dropUnknown === true) {
      for (const index of plan.dropCandidate) {
        authorizeDestructiveSchemaOperation(
          this,
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `Blueprint`, `Schema`, `SchemaManager`, `normalizeIndexSpec`, `MigrationLease`, `Migrator`, `OnlineMigrationCoordinator`, `OnlineMigrationPhase`, `DurableBackfillJob`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- Public entrypoint and cleanup contracts remain explicit.
- Topology capabilities are verified rather than inferred from profile names.
- Queues, byte buffers, registries, cursors, and background work remain bounded in production profiles.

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

## Source-derived operational names

- **Errors:** `RAWMONGO_BACKFILL_CHECKPOINT_STALLED`, `RAWMONGO_BACKFILL_FAILED`, `RAWMONGO_BACKFILL_FENCE_STALE`, `RAWMONGO_BACKFILL_PAUSED`, `RAWMONGO_BACKFILL_VERIFICATION_FAILED`, `RAWMONGO_ONLINE_MIGRATION_FAILED`, `RAWMONGO_ONLINE_MIGRATION_FENCE_STALE`, `RAWMONGO_ONLINE_MIGRATION_NOT_FOUND`, `RAWMONGO_ONLINE_MIGRATION_PAUSED`, `RAWMONGO_ONLINE_MIGRATION_ROLLBACK_UNAVAILABLE`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:migration/schema.js` | `Blueprint`, `Schema`, `SchemaManager`, `normalizeIndexSpec` | `27fbecf6334d` |
| `rawmongo:migration/migrator.js` | `MigrationLease`, `Migrator` | `64f787cd42bd` |
| `rawmongo:migration/online-migration.js` | `OnlineMigrationCoordinator`, `OnlineMigrationPhase` | `75a345029e21` |
| `rawmongo:migration/backfill-job.js` | `DurableBackfillJob` | `ce4eaaafc3d5` |

## Related pages

- [Run a durable backfill](/docs/1.x/rawmongo/cookbook/schema-migrations/run-a-durable-backfill)
- [Resume a change stream](/docs/1.x/rawmongo/cookbook/streams-files/resume-a-change-stream)

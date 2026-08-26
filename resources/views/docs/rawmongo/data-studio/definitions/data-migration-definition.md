---
id: "rawmongo-data-studio-definitions-data-migration-definition"
title: "DataMigrationDefinition"
description: "Understand DataMigrationDefinition within Definitions & Contracts, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "studio"
group: "studio-definitions"
pageType: "concept"
layer: "studio"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/studio"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# DataMigrationDefinition

Understand DataMigrationDefinition within Definitions & Contracts, including topology, correctness, failure, and production behavior.

> **Book:** Data Studio  
> **Section:** Definitions & Contracts  
> **Layer:** Data Studio control plane  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

Data Studio is a design and operational control plane over RawMongo. It discovers definitions, compiles manifests, analyzes models and schemas, previews factories and seeds, plans migrations, inspects caches and outboxes, and exposes a guarded local server.

Within that architecture, **DataMigrationDefinition** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about datamigrationdefinition. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { DataMigrationDefinition, Relation, RelationDefinition, assignRelation, createRelation, defineRelation } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `studio/contracts/DataMigrationDefinition.js` and is included to show the current contract shape without inventing an API.

````js
'use strict';
import { DataDefinition, normalizeSimpleDefinition } from './DataDefinition.js';
export class DataMigrationDefinition extends DataDefinition {
  static kind = 'migration'; static migration = null; static connection = null; static database = null; static changes = Object.freeze([]); static reversible = false;
  static describe() { return normalizeSimpleDefinition(this, 'migration', { migration: null, connection: null, database: null, changes: [], reversible: false }); }
}
export default DataMigrationDefinition;
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `DataMigrationDefinition`, `Relation`, `RelationDefinition`, `assignRelation`, `createRelation`, `defineRelation`, `getRelationDefinition`, `normalizeDefinition`, `relationDefinitions`, `relations`.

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

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:studio/contracts/DataMigrationDefinition.js` | `DataMigrationDefinition` | `15f77b6e5258` |
| `rawmongo:orm/relations.js` | `Relation`, `RelationDefinition`, `assignRelation`, `createRelation`, `defineRelation`, `getRelationDefinition`, `normalizeDefinition`, `relationDefinitions` | `90b3dcebf7f3` |

## Related pages

- [DataSeedDefinition](/docs/1.x/rawmongo/data-studio/definitions/data-seed-definition)
- [DataQueryDefinition](/docs/1.x/rawmongo/data-studio/definitions/data-query-definition)

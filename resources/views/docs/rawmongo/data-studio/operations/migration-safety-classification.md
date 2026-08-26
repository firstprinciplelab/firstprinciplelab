---
id: "rawmongo-data-studio-operations-migration-safety-classification"
title: "Migration Safety Classification"
description: "Operate Migration Safety Classification with bounded behavior, explicit guarantees, diagnostics, and recovery guidance."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "studio"
group: "studio-operations"
pageType: "operation"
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
# Migration Safety Classification

Operate Migration Safety Classification with bounded behavior, explicit guarantees, diagnostics, and recovery guidance.

> **Book:** Data Studio  
> **Section:** Operations Workflows  
> **Layer:** Data Studio control plane  
> **Page type:** `operation`  
> **Stability:** `public`

## What it is

Data Studio is a design and operational control plane over RawMongo. It discovers definitions, compiles manifests, analyzes models and schemas, previews factories and seeds, plans migrations, inspects caches and outboxes, and exposes a guarded local server.

Within that architecture, **Migration Safety Classification** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Treat this page as a runbook: establish preconditions, perform bounded actions, verify the outcome, and retain a rollback or recovery path.

Use this page when the application or operator needs to make a deliberate decision about migration safety classification. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { MigrationPlanner, QueryCacheDiagnostics, OutboxDiagnostics, PostAcknowledgementCoordinator } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `studio/migrations/MigrationPlanner.js` and is included to show the current contract shape without inventing an API.

````js
'use strict';

import { MigrationPlan } from './MigrationPlan.js';
import { MigrationSafetyClassifier } from './MigrationSafetyClassifier.js';

export class MigrationPlanner {
  constructor(options = {}) { this.classifier = options.classifier || new MigrationSafetyClassifier(options); }
  plan(input = {}) {
    const result = this.classifier.classifyAll(input.changes || [], input.context || input);
    return new MigrationPlan({
      ...input,
      changes: result.changes,
      safe: result.safe,
      online: result.online,
      highestRisk: result.highestRisk,
      approvals: result.approvals,
    });
  }
}

export default MigrationPlanner;
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `MigrationPlanner`, `QueryCacheDiagnostics`, `OutboxDiagnostics`, `PostAcknowledgementCoordinator`.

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
| `rawmongo:studio/migrations/MigrationPlanner.js` | `MigrationPlanner` | `08d43f65bc66` |
| `rawmongo:studio/cache/QueryCacheDiagnostics.js` | `QueryCacheDiagnostics` | `efa8ecac4dd4` |
| `rawmongo:studio/events/OutboxDiagnostics.js` | `OutboxDiagnostics` | `6b3c293e5176` |
| `rawmongo:operations/post-ack.js` | `PostAcknowledgementCoordinator` | `9849dabc822f` |

## Related pages

- [Data Generators](/docs/1.x/rawmongo/data-studio/design/data-generators)
- [Migration Plans](/docs/1.x/rawmongo/data-studio/operations/migration-plans)

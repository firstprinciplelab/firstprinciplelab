---
id: "rawmongo-data-studio-operations-schema-apply-guard"
title: "Schema Apply Guard"
description: "Operate Schema Apply Guard with bounded behavior, explicit guarantees, diagnostics, and recovery guidance."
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
# Schema Apply Guard

Operate Schema Apply Guard with bounded behavior, explicit guarantees, diagnostics, and recovery guidance.

> **Book:** Data Studio  
> **Section:** Operations Workflows  
> **Layer:** Data Studio control plane  
> **Page type:** `operation`  
> **Stability:** `public`

## What it is

Data Studio is a design and operational control plane over RawMongo. It discovers definitions, compiles manifests, analyzes models and schemas, previews factories and seeds, plans migrations, inspects caches and outboxes, and exposes a guarded local server.

Within that architecture, **Schema Apply Guard** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Treat this page as a runbook: establish preconditions, perform bounded actions, verify the outcome, and retain a rollback or recovery path.

Use this page when the application or operator needs to make a deliberate decision about schema apply guard. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { MigrationPlanner, QueryCacheDiagnostics, OutboxDiagnostics, AbstractCursor, Admin, AggregationCursor } from '#rawmongo';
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

The mapped implementation exposes or defines these relevant symbols: `MigrationPlanner`, `QueryCacheDiagnostics`, `OutboxDiagnostics`, `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection`, `CommandDescriptor`, `CommandDescriptorRegistry`, `Connection`, `ConnectionPool`.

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

## Testing

```bash
node --check resources/docs/rawmongo/examples/092-schema-drift-and-index-coverage/index.js
node resources/docs/rawmongo/examples/092-schema-drift-and-index-coverage/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:studio/migrations/MigrationPlanner.js` | `MigrationPlanner` | `08d43f65bc66` |
| `rawmongo:studio/cache/QueryCacheDiagnostics.js` | `QueryCacheDiagnostics` | `efa8ecac4dd4` |
| `rawmongo:studio/events/OutboxDiagnostics.js` | `OutboxDiagnostics` | `6b3c293e5176` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |

## Related pages

- [Event Projection](/docs/1.x/rawmongo/data-studio/operations/event-projection)
- [Collection and Index Inspection](/docs/1.x/rawmongo/data-studio/operations/collection-and-index-inspection)

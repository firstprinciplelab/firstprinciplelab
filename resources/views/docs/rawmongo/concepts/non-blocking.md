---
id: "rawmongo-concepts-non-blocking"
title: "Non-Blocking I/O and Cooperative Work"
description: "Understand Non-Blocking I/O and Cooperative Work within Core Concepts, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "concepts"
group: "core-concepts"
pageType: "concept"
layer: "overview"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Non-Blocking I/O and Cooperative Work

Understand Non-Blocking I/O and Cooperative Work within Core Concepts, including topology, correctness, failure, and production behavior.

> **Book:** Core Concepts  
> **Section:** Core Concepts  
> **Layer:** orientation and layer selection  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

Concept pages describe RawMongo invariants and boundaries. They are reasoning tools: use them to decide which layer owns an operation, what a result means, and how failure or cleanup must be handled.

Within that architecture, **Non-Blocking I/O and Cooperative Work** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about non-blocking i/o and cooperative work. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { AbstractCursor, Admin, AggregationCursor, AuditTrail, AuthMechanismRegistry, Binary } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `index.js` and is included to show the current contract shape without inventing an API.

````js
UnitOfWork,
  DomainEvent,
  AuditTrail,
  OutboxDispatcher,
  createUnitOfWork,
  currentUnitOfWork,
} from './orm/unit-of-work.js';

// ---------------------------------------------------------------------------
// Migrations, schema management, and GridFS
// ---------------------------------------------------------------------------
export { Schema, SchemaManager, Blueprint, normalizeIndexSpec } from './migration/schema.js';
export { Migrator, MigrationLease } from './migration/migrator.js';
export { SchemaManifest } from './migration/schema-manifest.js';
export { DeploymentCompatibilityBarrier } from './migration/deployment-barrier.js';
export { OnlineMigrationPhase, OnlineMigrationCoordinator } from './migration/online-migration.js';
export { DurableBackfillJob } from './migration/backfill-job.js';
export { GridFSBucket } from './gridfs/bucket.js';

// ---------------------------------------------------------------------------
// Bounded extension registries
// ---------------------------------------------------------------------------
export {
  ExtensionRegistry,
  RawMongoExtensions,
  createRawMongoExtensions,
  RAWMONGO_EXTENSION_LIMITS,
} from './extensions/registry.js';

// ---------------------------------------------------------------------------
// RawNode integrations retained from v1
// ---------------------------------------------------------------------------
export { RawNodeCache } from '#cache';
export { Redis };
export { jwt };
export { authenticate } from '#jwt';
export { session };
export {
  SessionManager,
  MemoryStore,
  NativeStore,
  MongoStore,
  MongoStore as SessionStore,
} from '#session';
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection`, `CommandDescriptor`, `CommandDescriptorRegistry`, `Connection`, `ConnectionPool`, `Db`, `Deadline`, `Decimal128`.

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

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |
| `rawmongo:public/core.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuthMechanismRegistry`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection` | `d9a5ec8b1659` |
| `rawmongo:public/driver.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `ChangeStream`, `ClientSession`, `Collection`, `Db`, `FindCursor` | `49c536bdfe18` |
| `rawmongo:public/orm.js` | `Factory`, `FactoryRegistry`, `FieldProtector`, `Model`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `Mongo` | `435a3dc0cf9d` |

## Related pages

- [Error and Recovery Model](/docs/1.x/rawmongo/concepts/errors-recovery)
- [Memory and Backpressure Model](/docs/1.x/rawmongo/concepts/memory-backpressure)

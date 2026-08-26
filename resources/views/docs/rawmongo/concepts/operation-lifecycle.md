---
id: "rawmongo-concepts-operation-lifecycle"
title: "The Operation Lifecycle"
description: "Understand The Operation Lifecycle within Core Concepts, including topology, correctness, failure, and production behavior."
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
# The Operation Lifecycle

Understand The Operation Lifecycle within Core Concepts, including topology, correctness, failure, and production behavior.

> **Book:** Core Concepts  
> **Section:** Core Concepts  
> **Layer:** orientation and layer selection  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

Concept pages describe RawMongo invariants and boundaries. They are reasoning tools: use them to decide which layer owns an operation, what a result means, and how failure or cleanup must be handled.

Within that architecture, **The Operation Lifecycle** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about the operation lifecycle. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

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
normalizeBulkOperations,
  planBulkWrite,
  createBulkWriteResult,
  executeBulkPlan,
  finalizeBulkWriteResult,
  assertReplacementDocument,
} from './operations/bulk.js';
export {
  isAcknowledgedWrite,
  attachRawWriteResult,
  assertWriteResult,
  normalizeWriteResult,
  normalizeInsertOneResult,
  normalizeInsertManyResult,
  normalizeUpdateResult,
  normalizeDeleteResult,
} from './results/write_result.js';
export * from './topology/index.js';
export {
  RetryBudget,
  sleep as retrySleep,
  isRetryableMongoError,
  shouldRetryCommand,
} from './retry.js';

// ---------------------------------------------------------------------------
// Fluent ORM and enterprise persistence patterns
// ---------------------------------------------------------------------------
export { Model } from './orm/model.js';
export { Mongo } from './orm/mongo.js';
export { QueryBuilder } from './orm/builder.js';
export { ModelDefinition, compileModelDefinition } from './orm/model-definition.js';
export { ModelIdentityPlanner, buildModelIdentityFilter } from './orm/identity-planner.js';
export { QueryAst, QuerySpecification, defineSpecification } from './orm/query-ast.js';
export { RawMongoManager } from './orm/connection-manager.js';
export { FieldProtector } from './orm/field-protection.js';
export { WritePlan, writePlan } from './orm/write-plan.js';
export { RelationBatchRegistry, getRelationBatchRegistry, relationBatchSignature } from './orm/relation-batch.js';
export { RawMongoTypeGenerator, generateRawMongoTypes } from './orm/type-generator.js';
export { Validator } from './orm/validator.js';
export { MongoRepository, TenantMongoRepository } from './orm/repository.js';
export { ModelFactory, Factory, FactoryRegistry } from './orm/factory.js';
export { QueryCacheCoordinator, createQueryCache } from './orm/cache.js';
export {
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

- [Connection and Resource Ownership](/docs/1.x/rawmongo/concepts/ownership)
- [Delivery Semantics](/docs/1.x/rawmongo/concepts/delivery-semantics)

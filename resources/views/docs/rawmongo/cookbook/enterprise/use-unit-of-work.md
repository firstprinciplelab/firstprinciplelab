---
id: "rawmongo-cookbook-enterprise-use-unit-of-work"
title: "Use Unit of Work"
description: "Complete Use Unit of Work through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "cookbook"
group: "cookbook-enterprise"
pageType: "how-to"
layer: "cookbook"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/orm"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Use Unit of Work

Complete Use Unit of Work through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Cookbook  
> **Section:** Transaction & Enterprise Recipes  
> **Layer:** cookbook  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Cookbook pages solve one bounded task. Each recipe declares the layer, profile, topology, ownership, cleanup, expected result, and failure behavior so it can be copied without silently weakening correctness.

Within that architecture, **Use Unit of Work** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about use unit of work. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { ClientSession, STATES, AuditTrail, DomainEvent, OutboxDispatcher, OutboxLeaseLostError } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer D — Enterprise Persistence

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/071-unit-of-work/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { Model, UnitOfWork } from '#rawmongo/orm';
import { MemoryMongoClient } from '#rawmongo/testing';

class AggregateUser extends Model {
  static collectionName = 'uow_users';
  static schema = Object.freeze({
    name: Object.freeze({ type: String, required: true }),
    email: Object.freeze({ type: String, required: true, lowercase: true }),
  });
  static fillable = Object.freeze(['name', 'email']);
}

export async function main() {
  const client = new MemoryMongoClient({ defaultDb: 'cookbook' });
  await client.connect();
  try {
    AggregateUser.setClient(client);
    AggregateUser.setDatabase('cookbook');
    const uow = new UnitOfWork(client, { outbox: false, audit: false, maxEntities: 10 });
    const aggregate = new AggregateUser({ name: 'Ada', email: 'ada@example.test' });
    uow.persist(aggregate);
    const report = await uow.flush({ outbox: false });
    assert.equal(report.inserted, 1);
    assert.equal(aggregate.isNew, false);
    print('unit-of-work', {
      report,
      snapshot: uow.snapshot(),
      aggregate: aggregate.toObject(),
    });
  } finally {
    await client.close();
  }
}

if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `ClientSession`, `STATES`, `AuditTrail`, `DomainEvent`, `OutboxDispatcher`, `OutboxLeaseLostError`, `UnitOfWork`, `UnitOfWorkCapacityError`, `createUnitOfWork`, `currentUnitOfWork`, `RAWMONGO_AUDIT_GENESIS_HASH`, `RawMongoAuditChain`, `RawMongoAuditChainConflictError`, `RawMongoAuditLedger`, `RawMongoAuditVerificationError`, `AbstractCursor`, `Admin`, `AggregationCursor`.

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

## Source-derived operational names

- **Errors:** `RAWMONGO_AUDIT_CHAIN_CONFLICT`, `RAWMONGO_AUDIT_CHAIN_INVALID`, `RAWMONGO_AUDIT_TRANSACTION_REQUIRED`, `RAWMONGO_OUTBOX_HANDLER_MISSING`, `RAWMONGO_OUTBOX_LEASE_LOST`, `RAWMONGO_OUTBOX_PAYLOAD_LIMIT`, `RAWMONGO_POST_ROLLBACK_ERROR`, `RAWMONGO_UNIT_OF_WORK_CAPACITY`, `RAWMONGO_UNIT_OF_WORK_IDENTITY_CONFLICT`
- **Events:** `observerError`

## Testing

```bash
node --check resources/docs/rawmongo/examples/071-unit-of-work/index.js
node resources/docs/rawmongo/examples/071-unit-of-work/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:driver/session.js` | `ClientSession`, `STATES` | `f03a67ad9a89` |
| `rawmongo:orm/unit-of-work.js` | `AuditTrail`, `DomainEvent`, `OutboxDispatcher`, `OutboxLeaseLostError`, `UnitOfWork`, `UnitOfWorkCapacityError`, `createUnitOfWork`, `currentUnitOfWork` | `d73f89c00356` |
| `rawmongo:orm/audit-chain.js` | `RAWMONGO_AUDIT_GENESIS_HASH`, `RawMongoAuditChain`, `RawMongoAuditChainConflictError`, `RawMongoAuditLedger`, `RawMongoAuditVerificationError` | `2a990c4df1f0` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |

## Related pages

- [Recover from commit ambiguity](/docs/1.x/rawmongo/cookbook/enterprise/recover-from-commit-ambiguity)
- [Record domain events](/docs/1.x/rawmongo/cookbook/enterprise/record-domain-events)

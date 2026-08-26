---
id: "rawmongo-internals-operation-context"
title: "Operation Context"
description: "Study Operation Context as internal architecture rather than an ordinary public application contract."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "internals"
group: "internals"
pageType: "internal"
layer: "internal"
stability: "internal"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/orm"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Operation Context

Study Operation Context as internal architecture rather than an ordinary public application contract.

> **Book:** Internal Architecture  
> **Section:** Internal Architecture  
> **Layer:** implementation architecture  
> **Page type:** `internal`  
> **Stability:** `internal`

## What it is

Internal architecture pages explain implementation structure, state machines, compilers, and control planes. They are not promises that application code may import private files; public entrypoints remain the compatibility boundary.

Within that architecture, **Operation Context** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this only to understand or maintain RawMongo internals. Application code should continue importing public entrypoints.

Use this page when the application or operator needs to make a deliberate decision about operation context. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { AbstractCursor, Admin, AggregationCursor, AuditTrail, AuthMechanismRegistry, Binary } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

RawMongo Operation Runtime

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/016-operation-context/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { createOperationContext } from '#rawmongo/core';

export async function main() {
    const context = createOperationContext('cookbook', { find: 'users', filter: { active: true } }, { timeoutMS: 2500, correlationId: 'cookbook-operation' }, { profile: 'enterprise' });
assert.equal(context.dbName, 'cookbook');
assert.equal(context.commandName, 'find');
assert.equal(context.correlationId, 'cookbook-operation');
print('operation-context', {
  operationId: context.operationId,
  correlationId: context.correlationId,
  dbName: context.dbName,
  commandName: context.commandName,
  phase: context.execution?.phase || null,
  deadline: context.deadline?.toJSON?.() || null,
});
  }

  if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection`, `CommandDescriptor`, `CommandDescriptorRegistry`, `Connection`, `ConnectionPool`, `Db`, `Deadline`, `Decimal128`.

The internal file boundaries may change while the public entrypoint remains stable. Treat class names, helper functions, state fields, and file locations here as maintainer information unless they are also exported publicly.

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

- **Errors:** `RAWMONGO_CLIENT_CLOSED`, `RAWMONGO_IMMUTABLE_FIELD`
- **Events:** `credentialsRotated`, `observerError`, `tlsContextRotated`, `topologyError`

## Testing

```bash
node --check resources/docs/rawmongo/examples/016-operation-context/index.js
node resources/docs/rawmongo/examples/016-operation-context/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |
| `rawmongo:operations/executor.js` | `OperationExecutor` | `a388feab85b8` |
| `rawmongo:driver/mongo_client.js` | `MongoClient` | `0223323dbdc0` |
| `rawmongo:orm/model.js` | `Model` | `0159a1ed5726` |

## Related pages

- [Server Selection](/docs/1.x/rawmongo/internals/server-selection)
- [Command Descriptor Registry](/docs/1.x/rawmongo/internals/command-descriptor-registry)

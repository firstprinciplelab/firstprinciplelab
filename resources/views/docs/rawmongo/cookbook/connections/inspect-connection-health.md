---
id: "rawmongo-cookbook-connections-inspect-connection-health"
title: "Inspect connection health"
description: "Complete Inspect connection health through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "cookbook"
group: "cookbook-connections"
pageType: "how-to"
layer: "cookbook"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Inspect connection health

Complete Inspect connection health through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Cookbook  
> **Section:** Connection Recipes  
> **Layer:** cookbook  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Cookbook pages solve one bounded task. Each recipe declares the layer, profile, topology, ownership, cleanup, expected result, and failure behavior so it can be copied without silently weakening correctness.

Within that architecture, **Inspect connection health** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about inspect connection health. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { MongoUri, parseMongoUri, MongoClient, AbstractCursor, Admin, AggregationCursor } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Production and Enterprise Operations

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/086-health-and-readiness/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { MemoryMongoClient } from '#rawmongo/testing';

export async function main() {
    const client = new MemoryMongoClient();
await client.connect();
const live = { ok: client.s.connected, state: client.s.connected ? 'ready' : 'closed' };
const ready = { ok: client.capabilities().sessions === true, topology: client.capabilities().topologyType };
assert.equal(live.ok, true);
assert.equal(ready.ok, true);
print('health-and-readiness', { liveness: live, readiness: ready, distinction: 'liveness is process/runtime state; readiness is ability to accept the configured workload' });
await client.close();
  }

  if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `MongoUri`, `parseMongoUri`, `MongoClient`, `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection`, `CommandDescriptor`, `CommandDescriptorRegistry`, `Connection`, `ConnectionPool`.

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
- Relevant source-read environment keys: `MONGO_SCHEMA_PATH`.

## Source-derived operational names

- **Errors:** `RAWMONGO_AUDIT_LEDGER_REQUIRED`, `RAWMONGO_CLIENT_CLOSED`, `RAWMONGO_CLIENT_REQUIRED`, `RAWMONGO_MIGRATION_NAME_REQUIRED`, `RAWMONGO_SCHEMA_COLLECTION_REQUIRED`, `RAWMONGO_SCHEMA_NAME_REQUIRED`, `RAWMONGO_SCHEMA_PLAN_STRICT_FAILED`, `RAWMONGO_SCHEMA_REFERENCE_REQUIRED`, `RAWMONGO_TYPE_MODELS_REQUIRED`
- **Events:** `credentialsRotated`, `observerError`, `tlsContextRotated`, `topologyError`
- **Commands:** `mongo:connections`, `mongo:descriptors`, `mongo:resources`

## Testing

```bash
node --check resources/docs/rawmongo/examples/086-health-and-readiness/index.js
node resources/docs/rawmongo/examples/086-health-and-readiness/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:core/uri.js` | `MongoUri`, `parseMongoUri` | `71737eefa04c` |
| `rawmongo:driver/mongo_client.js` | `MongoClient` | `0223323dbdc0` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |
| `rawmongo:cli/commands.js` | `RawMongoAuditVerifyCommand`, `RawMongoCommand`, `RawMongoConnectionsCommand`, `RawMongoConsoleServiceProvider`, `RawMongoDescriptorsCommand`, `RawMongoFlightCommand`, `RawMongoHealthCommand`, `RawMongoMakeMigrationCommand` | `db240d551c68` |

## Related pages

- [Rotate credentials](/docs/1.x/rawmongo/cookbook/connections/rotate-credentials)
- [Insert one and many](/docs/1.x/rawmongo/cookbook/driver/insert-one-and-many)

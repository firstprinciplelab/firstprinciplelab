---
id: "rawmongo-cookbook-production-size-a-pool"
title: "Size a pool"
description: "Complete Size a pool through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "cookbook"
group: "cookbook-production"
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
# Size a pool

Complete Size a pool through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Cookbook  
> **Section:** Production Recipes  
> **Layer:** cookbook  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Cookbook pages solve one bounded task. Each recipe declares the layer, profile, topology, ownership, cleanup, expected result, and failure behavior so it can be copied without silently weakening correctness.

Within that architecture, **Size a pool** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about size a pool. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Connection, ConnectionPool, Server, AbstractCursor, Admin, AggregationCursor } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer B — Core Mongo Driver

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/014-connection-pool/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { ConnectionPool } from '#rawmongo/core';

export async function main() {
  let sequence = 0;
  const pool = new ConnectionPool({
    address: 'scripted:27017',
    minPoolSize: 0,
    maxPoolSize: 2,
    maxWaitQueueSize: 1,
    waitQueueTimeoutMS: 1000,
  });

  // The pool intentionally has no public test-only connectionFactory option.
  // For this offline lifecycle probe, replace the internal creator with the
  // same minimal connection contract used by the pool itself.
  pool._createConnection = async () => ({
    id: `c-${++sequence}`,
    isReady: true,
    isDestroyed: false,
    generation: pool.generation,
    lastUsedAt: Date.now(),
    hello: { ok: 1, maxWireVersion: 25 },
    destroy() { this.isDestroyed = true; },
  });

  await pool.connect();
  const first = await pool.acquire();
  const second = await pool.acquire();
  const queued = pool.acquire({ timeoutMS: 1000 });
  await assert.rejects(
    pool.acquire({ timeoutMS: 1000 }),
    (error) => /capacity/i.test(error.message),
  );
  pool.release(first);
  const third = await queued;
  pool.release(second);
  pool.release(third);
  const snapshot = pool.snapshot();
  assert.equal(snapshot.available <= 2, true);
  await pool.close();
  print('connection-pool', snapshot);
}

if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `Connection`, `ConnectionPool`, `Server`, `AbstractCursor`, `Admin`, `AggregationCursor`, `AuthMechanismRegistry`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection`, `CommandDescriptor`, `CommandDescriptorRegistry`, `Db`, `Deadline`, `DeliveryState`, `DestructiveIntent`, `ExtensionRegistry`.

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
- Relevant source-read environment keys: `APP_ENV`, `APP_NAME`, `DB_CONNECTION`, `MONGO_APP_NAME`, `MONGO_AUDIT_COLLECTION`, `MONGO_AUDIT_DATABASE`, `MONGO_AUDIT_ENABLED`, `MONGO_AUDIT_INCLUDE_VALUES`, `MONGO_AUDIT_KEY_ID`, `MONGO_AUDIT_MINIMUM_KEY_BYTES`, `MONGO_AUDIT_REDACT_FIELDS`, `MONGO_AUDIT_REQUIRED`, `MONGO_AUDIT_REQUIRE_TRANSACTION`, `MONGO_AUDIT_SECRET`, `MONGO_AUDIT_STATE_COLLECTION`, `MONGO_AUDIT_STREAM`, `MONGO_AUTH_TIMEOUT_MS`, `MONGO_BACKFILL_BATCH_SIZE`, `MONGO_BACKFILL_COLLECTION`, `MONGO_BACKFILL_HEARTBEAT_MS`, `MONGO_BACKFILL_LEASE_MS`, `MONGO_BIND_NAMESPACED_EXPORTS`, `MONGO_BOOT_CONCURRENCY`, `MONGO_BOOT_SUMMARY` and 183 more.

## Source-derived operational names

- **Errors:** `RAWMONGO_CONFIGURATION_ERROR`, `RAWMONGO_INBOUND_FRAME_BUDGET`, `RAWMONGO_INFLIGHT_LIMIT`, `RAWMONGO_OUTBOUND_MEMORY_BUDGET`
- **Events:** `backpressure`, `close`, `commandResponse`, `connectionBackpressure`, `connectionCheckedIn`, `connectionCheckedOut`, `connectionCheckoutQueued`, `connectionClosed`, `connectionCreated`, `connectionError`, `connectionPoolCleared`, `connectionPoolClosed`, `connectionPoolCreated`, `connectionPoolReady`, `connectionReady`, `connectionWriteQueued`, `orphanResponse`, `ready`, `serverClosed`, `serverDescriptionChanged`, `serverError`, `serverHeartbeatFailed`, `serverHeartbeatSucceeded`, `serverOpening`

## Testing

```bash
node --check resources/docs/rawmongo/examples/014-connection-pool/index.js
node resources/docs/rawmongo/examples/014-connection-pool/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:config/rawmongo.js` | No public symbol inferred; see source excerpt. | `73aeac62188a` |
| `rawmongo:core/pool.js` | `Connection`, `ConnectionPool` | `cc8f1296c80f` |
| `rawmongo:topology/server.js` | `Server` | `72bbc28acfb1` |
| `rawmongo:public/core.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuthMechanismRegistry`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection` | `d9a5ec8b1659` |

## Related pages

- [Start the local Studio server](/docs/1.x/rawmongo/cookbook/data-studio/start-the-local-studio-server)
- [Configure deadlines](/docs/1.x/rawmongo/cookbook/production/configure-deadlines)

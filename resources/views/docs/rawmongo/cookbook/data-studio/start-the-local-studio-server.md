---
id: "rawmongo-cookbook-data-studio-start-the-local-studio-server"
title: "Start the local Studio server"
description: "Complete Start the local Studio server through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "cookbook"
group: "cookbook-studio"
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
# Start the local Studio server

Complete Start the local Studio server through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Cookbook  
> **Section:** Data Studio Recipes  
> **Layer:** cookbook  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Cookbook pages solve one bounded task. Each recipe declares the layer, profile, topology, ownership, cleanup, expected result, and failure behavior so it can be copied without silently weakening correctness.

Within that architecture, **Start the local Studio server** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about start the local studio server. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Server, SingleTopologyAdapter, Topology, RetryBudget, isRetryableMongoError, shouldRetryCommand } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer F — Data Studio

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/098-local-data-studio/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { DataStudioServer } from '#rawmongo/studio';

export async function main() {
    const server = new DataStudioServer({ host: '127.0.0.1', port: 0, readOnly: true, allowRemote: false, authorize: async () => true });
assert.equal(server.host, '127.0.0.1');
assert.equal(server.readOnly, true);
assert.equal(server.allowRemote, false);
print('local-data-studio', { configured: true, listenerStarted: false, address: server.address() });
await server.close();
  }

  if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `Server`, `SingleTopologyAdapter`, `Topology`, `RetryBudget`, `isRetryableMongoError`, `shouldRetryCommand`, `sleep`, `assertWriteResult`, `attachRawWriteResult`, `isAcknowledgedWrite`, `normalizeDeleteResult`, `normalizeInsertManyResult`, `normalizeInsertOneResult`, `normalizeUpdateResult`, `normalizeWriteResult`.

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

- **Errors:** `RAWMONGO_DEADLINE_EXCEEDED`, `RAWMONGO_RETRY_BUDGET_EXHAUSTED`
- **Events:** `serverClosed`, `serverDescriptionChanged`, `serverError`, `serverHeartbeatFailed`, `serverHeartbeatSucceeded`, `serverOpening`, `serverRemoved`, `serverSelectionFailed`, `serverSelectionStarted`, `serverSelectionSucceeded`, `srvRecordDiscovery`, `topologyClosed`, `topologyConfigurationChanged`, `topologyDescriptionChanged`, `topologyError`, `topologyOpening`, `topologyReady`

## Testing

```bash
node --check resources/docs/rawmongo/examples/098-local-data-studio/index.js
node resources/docs/rawmongo/examples/098-local-data-studio/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:topology/server.js` | `Server` | `72bbc28acfb1` |
| `rawmongo:topology/topology.js` | `SingleTopologyAdapter`, `Topology` | `e7a267ac811a` |
| `rawmongo:retry.js` | `RetryBudget`, `isRetryableMongoError`, `shouldRetryCommand`, `sleep` | `cd314786a98a` |
| `rawmongo:results/write_result.js` | `assertWriteResult`, `attachRawWriteResult`, `isAcknowledgedWrite`, `normalizeDeleteResult`, `normalizeInsertManyResult`, `normalizeInsertOneResult`, `normalizeUpdateResult`, `normalizeWriteResult` | `72cd741f126e` |

## Related pages

- [Create a story and snapshot](/docs/1.x/rawmongo/cookbook/data-studio/create-a-story-and-snapshot)
- [Size a pool](/docs/1.x/rawmongo/cookbook/production/size-a-pool)

---
id: "rawmongo-production-topology-replica-set-deployment"
title: "Replica Set Deployment"
description: "Operate Replica Set Deployment with bounded behavior, explicit guarantees, diagnostics, and recovery guidance."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "production"
group: "production-topology"
pageType: "operation"
layer: "operations"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Replica Set Deployment

Operate Replica Set Deployment with bounded behavior, explicit guarantees, diagnostics, and recovery guidance.

> **Book:** Production & Operations  
> **Section:** Topology & Consistency  
> **Layer:** production operations  
> **Page type:** `operation`  
> **Stability:** `public`

## What it is

Production operation requires explicit topology, consistency, capacity, security, observability, deployment, recovery, and shutdown decisions. Profiles strengthen defaults but never create server capabilities that the connected topology does not provide.

Within that architecture, **Replica Set Deployment** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Treat this page as a runbook: establish preconditions, perform bounded actions, verify the outcome, and retain a rollback or recovery path.

Use this page when the application or operator needs to make a deliberate decision about replica set deployment. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { MongoUri, parseMongoUri, ClientSession, STATES, ChangeStream, isResumableChangeStreamError } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer B — Core Mongo Driver

**Topology gate:** The demonstrated decision surface varies by topology; verify against the connected deployment.

The complete example is installed at `resources/docs/rawmongo/examples/015-topology-and-server-selection/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { normalizeReadPreference, CommandDescriptorRegistry } from '#rawmongo/core';

export async function main() {
    const read = normalizeReadPreference({ mode: 'secondaryPreferred', tags: [{ region: 'east' }], maxStalenessSeconds: 120 });
assert.equal(read.mode, 'secondaryPreferred');
const registry = new CommandDescriptorRegistry({ profile: 'enterprise' });
const command = registry.resolve('find');
assert.equal(command.category, 'read');
print('topology-and-server-selection', { readPreference: read, descriptor: command.toJSON() });
  }

  if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `MongoUri`, `parseMongoUri`, `ClientSession`, `STATES`, `ChangeStream`, `isResumableChangeStreamError`, `SingleTopologyAdapter`, `Topology`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- Schema and operational changes must be planned, bounded, observable, and verifiable before compatibility is removed.
- Leases and fencing protect ownership; stale workers must not advance durable state.

## Failure and delivery semantics

Reads, metadata operations, and local compilation can still fail because of cancellation, deadlines, selection, checkout, network, server, decode, validation, configuration, or policy errors. Preserve the RawMongo error code, phase, topology evidence, and cause when translating errors at an application boundary.

## Production considerations

- Set explicit deadlines and propagate `AbortSignal` where the public API accepts it.
- Bound pool, queue, in-flight request, message, cursor, cache, registry, and diagnostic capacities.
- Redact credentials, URIs, commands, protected fields, and tenant-sensitive values before logs or diagnostics leave the process.
- Keep discovery, manifest compilation, source scanning, and file I/O out of request hot paths.
- Close owned clients, sessions, cursors, streams, workers, Studio servers, and change streams during graceful teardown.

## Source-derived operational names

- **Errors:** `RAWMONGO_POST_ROLLBACK_ERROR`
- **Events:** `change`, `checkpointError`, `close`, `error`, `init`, `invalidate`, `observerError`, `resume`, `resumeAttempt`, `resumeTokenChanged`, `serverDescriptionChanged`, `serverError`, `serverRemoved`, `serverSelectionFailed`, `serverSelectionStarted`, `serverSelectionSucceeded`, `srvRecordDiscovery`, `streamError`, `topologyClosed`, `topologyConfigurationChanged`, `topologyDescriptionChanged`, `topologyError`, `topologyOpening`, `topologyReady`

## Testing

```bash
node --check resources/docs/rawmongo/examples/015-topology-and-server-selection/index.js
node resources/docs/rawmongo/examples/015-topology-and-server-selection/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:core/uri.js` | `MongoUri`, `parseMongoUri` | `71737eefa04c` |
| `rawmongo:driver/session.js` | `ClientSession`, `STATES` | `f03a67ad9a89` |
| `rawmongo:driver/change_stream.js` | `ChangeStream`, `isResumableChangeStreamError` | `34c7cb632d72` |
| `rawmongo:topology/topology.js` | `SingleTopologyAdapter`, `Topology` | `e7a267ac811a` |

## Related pages

- [Standalone Deployment](/docs/1.x/rawmongo/production/topology/standalone-deployment)
- [Sharded Deployment](/docs/1.x/rawmongo/production/topology/sharded-deployment)

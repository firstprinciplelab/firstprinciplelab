---
id: "rawmongo-production-lifecycle-eager-vs-lazy-connection"
title: "Eager vs Lazy Connection"
description: "Operate Eager vs Lazy Connection with bounded behavior, explicit guarantees, diagnostics, and recovery guidance."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "production"
group: "production-lifecycle"
pageType: "operation"
layer: "operations"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/migrations"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Eager vs Lazy Connection

Operate Eager vs Lazy Connection with bounded behavior, explicit guarantees, diagnostics, and recovery guidance.

> **Book:** Production & Operations  
> **Section:** Lifecycle & Deployment  
> **Layer:** production operations  
> **Page type:** `operation`  
> **Stability:** `public`

## What it is

Production operation requires explicit topology, consistency, capacity, security, observability, deployment, recovery, and shutdown decisions. Profiles strengthen defaults but never create server capabilities that the connected topology does not provide.

Within that architecture, **Eager vs Lazy Connection** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Treat this page as a runbook: establish preconditions, perform bounded actions, verify the outcome, and retain a rollback or recovery path.

Use this page when the application or operator needs to make a deliberate decision about eager vs lazy connection. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { RawMongoServiceProvider, DeploymentCompatibilityBarrier } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer B — Core Mongo Driver

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/010-application-service-provider/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { RawMongoServiceProvider } from '#rawmongo/integrations';
import { MemoryMongoClient } from '#rawmongo/testing';

export async function main() {
    const bindings = new Map();
const app = {
  singleton(key, factory) { bindings.set(key, { factory, value: undefined }); },
  bind(key, factory) { this.singleton(key, factory); },
  has(key) { return bindings.has(key); },
  resolve(key) {
    if (key === 'config') return { get(path) { if (path === 'rawmongo') return { enabled: true, database: 'cookbook', commands: false }; if (path === 'database.connections') return { mongodb: { host: '127.0.0.1', port: 27017, database: 'cookbook' } }; } };
    const entry = bindings.get(key);
    if (!entry) return null;
    if (entry.value === undefined) entry.value = entry.factory();
    return entry.value;
  },
};
const client = new MemoryMongoClient({ defaultDb: 'cookbook' });
const provider = new RawMongoServiceProvider(app, { client, commands: false });
provider.register();
assert.equal(app.resolve('rawmongo.client'), client);
assert.equal(typeof app.resolve('rawmongo.unitOfWork'), 'function');
await provider.boot();
await provider.teardown();
print('application-service-provider', { bindings: [...bindings.keys()].sort() });
  }

  if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `RawMongoServiceProvider`, `DeploymentCompatibilityBarrier`.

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
- Relevant source-read environment keys: `RAWMONGO_BASELINE_ROOT`, `RAWNODE_BSON_ENTRY`, `RAWNODE_BUILD_ID`, `VALIDATION_BENCH_ITERATIONS`, `VALIDATION_BENCH_ROUNDS`.

## Source-derived operational names

- **Errors:** `RAWMONGO_AUDIT_KEY_REQUIRED`, `RAWMONGO_DEPLOYMENT_BARRIER_BLOCKED`, `RAWMONGO_DEPLOYMENT_BARRIER_INSUFFICIENT_INSTANCES`

## Testing

```bash
node --check resources/docs/rawmongo/examples/010-application-service-provider/index.js
node resources/docs/rawmongo/examples/010-application-service-provider/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:integrations/RawMongoServiceProvider.js` | `RawMongoServiceProvider` | `7691c3ab6271` |
| `rawmongo:migration/deployment-barrier.js` | `DeploymentCompatibilityBarrier` | `65ff03513be5` |
| `rawmongo:tools/validate-release.js` | No public symbol inferred; see source excerpt. | `da1ca268a29d` |
| `rawmongo:tools/check-compatibility.js` | No public symbol inferred; see source excerpt. | `82c3263b4fc4` |

## Related pages

- [Startup Sequence](/docs/1.x/rawmongo/production/lifecycle/startup-sequence)
- [Readiness Gates](/docs/1.x/rawmongo/production/lifecycle/readiness-gates)

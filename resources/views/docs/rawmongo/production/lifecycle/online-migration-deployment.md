---
id: "rawmongo-production-lifecycle-online-migration-deployment"
title: "Online Migration Deployment"
description: "Operate Online Migration Deployment with bounded behavior, explicit guarantees, diagnostics, and recovery guidance."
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
# Online Migration Deployment

Operate Online Migration Deployment with bounded behavior, explicit guarantees, diagnostics, and recovery guidance.

> **Book:** Production & Operations  
> **Section:** Lifecycle & Deployment  
> **Layer:** production operations  
> **Page type:** `operation`  
> **Stability:** `public`

## What it is

Production operation requires explicit topology, consistency, capacity, security, observability, deployment, recovery, and shutdown decisions. Profiles strengthen defaults but never create server capabilities that the connected topology does not provide.

Within that architecture, **Online Migration Deployment** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Treat this page as a runbook: establish preconditions, perform bounded actions, verify the outcome, and retain a rollback or recovery path.

Use this page when the application or operator needs to make a deliberate decision about online migration deployment. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { RawMongoServiceProvider, DeploymentCompatibilityBarrier } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `integrations/RawMongoServiceProvider.js` and is included to show the current contract shape without inventing an API.

````js
if (this.settings.commands !== false && this.settings.commands?.enabled !== false && this.options.commands !== false) {
      new RawMongoConsoleServiceProvider(this.app, {
        dbName: database,
        migrationsPath: migrations.path,
        schemasPath: this.settings.schemas?.path,
        migrator: migrations,
        schemaDefinitions: this.settings.schemas,
        generation: this.settings.generation,
        types: this.settings.types,
      }).register();
    }
  }

  async boot() {
    if (!this.client || this.settings?.enabled === false) return;
    const logger = safeResolve(this.app, 'logger', console);
    const database = this.settings.database || this.client?.s?.defaultDb || 'rawnode';
    Mongo.setApplication(this.app);
    Model.setManager(this.manager);
    if (this.fieldProtector) Model.setFieldProtector(this.fieldProtector);
    if (this.client._globalModelBinding !== false) {
      Mongo.setClient(this.client, { dbName: database });
      Model.setClient(this.client);
      Model._dbName = database;
    } else {
      Mongo.setClient(this.client, { dbName: database, syncModel: false });
    }

    const cacheBinding = this.settings.cache?.binding || 'cache';
    if (this.settings.cache?.enabled === true && safeHas(this.app, cacheBinding)) {
      const cache = safeResolve(this.app, cacheBinding);
      const coordinator = cache instanceof QueryCacheCoordinator
        ? cache
        : new QueryCacheCoordinator(cache, this.settings.cache || {});
      this.queryCache = coordinator;
      this.client.setQueryCache(coordinator);
      Model.setCache(coordinator);
    }

    const requested = new Set((this.settings.eagerConnections || []).map(String));
    if (this.settings.lazy !== true && this.settings.eagerConnect !== false) requested.add(this.manager.defaultConnection);
    if (!requested.size) return;
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `RawMongoServiceProvider`, `DeploymentCompatibilityBarrier`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- Schema and operational changes must be planned, bounded, observable, and verifiable before compatibility is removed.
- Leases and fencing protect ownership; stale workers must not advance durable state.

## Failure and delivery semantics

| State | Meaning for application recovery |
| --- | --- |
| `notAdmitted` | RawMongo did not admit the operation to the connection write path. |
| `queued` | The operation entered an outbound queue but was not yet confirmed written. |
| `written` | Bytes were written to the transport; server execution may still be unknown. |
| `possiblyExecuted` | RawMongo has evidence that execution may have occurred. |
| `serverRejected` | MongoDB returned a rejection rather than an acknowledgement. |
| `acknowledged` | MongoDB acknowledged the operation; the database command must not be replayed because later application work failed. |
| `outcomeUnknown` | RawMongo cannot determine the final database outcome; recovery requires idempotency or reconciliation. |

For `possiblyExecuted` or `outcomeUnknown`, recover through idempotency, reconciliation, a durable operation record, or a domain-specific lookup. Do not translate uncertainty into an automatic duplicate write.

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

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:integrations/RawMongoServiceProvider.js` | `RawMongoServiceProvider` | `7691c3ab6271` |
| `rawmongo:migration/deployment-barrier.js` | `DeploymentCompatibilityBarrier` | `65ff03513be5` |
| `rawmongo:tools/validate-release.js` | No public symbol inferred; see source excerpt. | `da1ca268a29d` |
| `rawmongo:tools/check-compatibility.js` | No public symbol inferred; see source excerpt. | `82c3263b4fc4` |

## Related pages

- [Schema Manifest Gate](/docs/1.x/rawmongo/production/lifecycle/schema-manifest-gate)
- [Backfill Deployment](/docs/1.x/rawmongo/production/lifecycle/backfill-deployment)

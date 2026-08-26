---
id: "rawmongo-cookbook-production-perform-graceful-shutdown"
title: "Perform graceful shutdown"
description: "Complete Perform graceful shutdown through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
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
# Perform graceful shutdown

Complete Perform graceful shutdown through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Cookbook  
> **Section:** Production Recipes  
> **Layer:** cookbook  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Cookbook pages solve one bounded task. Each recipe declares the layer, profile, topology, ownership, cleanup, expected result, and failure behavior so it can be copied without silently weakening correctness.

Within that architecture, **Perform graceful shutdown** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about perform graceful shutdown. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import * as RawMongo from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `config/rawmongo.js` and is included to show the current contract shape without inventing an API.

````js
eagerConnections: list('MONGO_EAGER_CONNECTIONS'),
  failFast: boolean('MONGO_FAIL_FAST', production),
  bootSummary: boolean('MONGO_BOOT_SUMMARY', true),
  bootConcurrency: integer('MONGO_BOOT_CONCURRENCY', 4, { min: 1, max: 64 }),
  shutdownConcurrency: integer('MONGO_SHUTDOWN_CONCURRENCY', 4, { min: 1, max: 64 }),
  readyTimeoutMS: integer('MONGO_READY_TIMEOUT_MS', 15_000),
  shutdownTimeoutMS: integer('MONGO_SHUTDOWN_TIMEOUT_MS', 5_000),

  pool: {
    minPoolSize: integer('MONGO_MIN_POOL_SIZE', production ? 0 : 1),
    maxPoolSize: integer('MONGO_MAX_POOL_SIZE', production ? 100 : 10, { min: 1 }),
    maxConnecting: integer('MONGO_MAX_CONNECTING', 2, { min: 1 }),
    waitQueueTimeoutMS: integer('MONGO_WAIT_QUEUE_TIMEOUT_MS', production ? 10_000 : 5_000),
    maxWaitQueueSize: integer('MONGO_MAX_WAIT_QUEUE_SIZE'),
    maxIdleTimeMS: integer('MONGO_MAX_IDLE_TIME_MS', production ? 60_000 : 0),
  },

  timeouts: {
    timeoutMS: integer('MONGO_TIMEOUT_MS', profile === 'strict' ? 30_000 : 0),
    serverSelectionTimeoutMS: integer('MONGO_SERVER_SELECTION_TIMEOUT_MS', 30_000),
    connectTimeoutMS: integer('MONGO_CONNECT_TIMEOUT_MS', 10_000),
    handshakeTimeoutMS: integer('MONGO_HANDSHAKE_TIMEOUT_MS', 10_000),
    authTimeoutMS: integer('MONGO_AUTH_TIMEOUT_MS', 15_000),
    socketTimeoutMS: integer('MONGO_SOCKET_TIMEOUT_MS', 0),
  },

  retry: {
    retryReads: boolean('MONGO_RETRY_READS', production),
    retryWrites: boolean('MONGO_RETRY_WRITES', production),
    retries: integer('MONGO_RETRY_ATTEMPTS', production ? 1 : 0),
    baseDelayMS: integer('MONGO_RETRY_BASE_DELAY_MS', 25),
    maxDelayMS: integer('MONGO_RETRY_MAX_DELAY_MS', 1_000),
    jitter: number('MONGO_RETRY_JITTER', 0.2, { min: 0, max: 1 }),
  },

  topology: {
    engine: string('MONGO_TOPOLOGY_ENGINE', profile === 'compat' ? 'auto' : 'sdam'),
    replicaSet: string('MONGO_REPLICA_SET'),
    directConnection: boolean('MONGO_DIRECT_CONNECTION'),
    loadBalanced: boolean('MONGO_LOAD_BALANCED'),
    heartbeatFrequencyMS: integer('MONGO_HEARTBEAT_FREQUENCY_MS', 10_000),
    minHeartbeatFrequencyMS: integer('MONGO_MIN_HEARTBEAT_FREQUENCY_MS', 500),
    localThresholdMS: integer('MONGO_LOCAL_THRESHOLD_MS', 15),
    streamingMonitoring: boolean('MONGO_STREAMING_MONITORING', true),
````

## How it works

The implementation is reached through the mapped public entrypoint and delegates to the source files listed below.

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

- **Errors:** `RAWMONGO_CONFIGURATION_ERROR`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:config/rawmongo.js` | No public symbol inferred; see source excerpt. | `73aeac62188a` |

## Related pages

- [Add readiness and liveness endpoints](/docs/1.x/rawmongo/cookbook/production/add-readiness-and-liveness-endpoints)
- [Validate a release](/docs/1.x/rawmongo/cookbook/production/validate-a-release)

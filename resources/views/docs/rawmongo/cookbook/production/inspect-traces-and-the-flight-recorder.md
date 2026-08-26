---
id: "rawmongo-cookbook-production-inspect-traces-and-the-flight-recorder"
title: "Inspect traces and the flight recorder"
description: "Complete Inspect traces and the flight recorder through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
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
imports: ["#rawmongo", "#rawmongo/observability"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Inspect traces and the flight recorder

Complete Inspect traces and the flight recorder through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Cookbook  
> **Section:** Production Recipes  
> **Layer:** cookbook  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Cookbook pages solve one bounded task. Each recipe declares the layer, profile, topology, ownership, cleanup, expected result, and failure behavior so it can be copied without silently weakening correctness.

Within that architecture, **Inspect traces and the flight recorder** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about inspect traces and the flight recorder. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { AbstractCursor, Admin, AggregationCursor, AuditTrail, AuthMechanismRegistry, Binary } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `config/rawmongo.js` and is included to show the current contract shape without inventing an API.

````js
logCommandFailures: boolean('MONGO_LOG_COMMAND_FAILURES', true),
    includeStackInDevelopment: boolean('MONGO_INCLUDE_STACK_IN_DEVELOPMENT', true),
    tracingEnabled: boolean('MONGO_TRACING_ENABLED', profile !== 'compat'),
    tracingMaxFinished: integer('MONGO_TRACING_MAX_FINISHED', production ? 512 : 1_024, { min: 1 }),
    flightRecorderEnabled: boolean('MONGO_FLIGHT_RECORDER_ENABLED', profile !== 'compat'),
    flightRecorderMaxItems: integer('MONGO_FLIGHT_RECORDER_MAX_ITEMS', production ? 1_024 : 2_048, { min: 1 }),
    flightRecorderMaxBytes: integer('MONGO_FLIGHT_RECORDER_MAX_BYTES', production ? 8 * 1024 * 1024 : 16 * 1024 * 1024, { min: 1_024 }),
    metricsMaxInstruments: integer('MONGO_METRICS_MAX_INSTRUMENTS', 1_000, { min: 1 }),
    metricsMaxSeries: integer('MONGO_METRICS_MAX_SERIES', 20_000, { min: 1 }),
    metricsMaxSeriesPerInstrument: integer('MONGO_METRICS_MAX_SERIES_PER_INSTRUMENT', 2_000, { min: 1 }),
    metricsMaxLabels: integer('MONGO_METRICS_MAX_LABELS', 16, { min: 0, max: 256 }),
    metricsMaxLabelValueBytes: integer('MONGO_METRICS_MAX_LABEL_VALUE_BYTES', 256, { min: 1 }),
    metricsCardinalityPolicy: string('MONGO_METRICS_CARDINALITY_POLICY', profile === 'strict' ? 'error' : profile === 'compat' ? 'drop' : 'coalesce'),
  },

  health: {
    checkOnBoot: boolean('MONGO_HEALTH_CHECK_ON_BOOT', true),
    ping: boolean('MONGO_HEALTH_PING', true),
    timeoutMS: integer('MONGO_HEALTH_TIMEOUT_MS', 2_000, { min: 1 }),
    connectOnReadiness: boolean('MONGO_CONNECT_ON_READINESS', true),
    includeOptional: boolean('MONGO_HEALTH_INCLUDE_OPTIONAL', false),
  },

  cache: {
    enabled: boolean('MONGO_CACHE_ENABLED', true),
    required: boolean('MONGO_CACHE_REQUIRED', false),
    binding: string('MONGO_CACHE_BINDING', 'cache'),
    store: string('MONGO_CACHE_STORE'),
    prefix: string('MONGO_CACHE_PREFIX', 'rawmongo:qcache'),
    staleSeconds: integer('MONGO_CACHE_STALE_SECONDS', 30),
    negativeTTLSeconds: integer('MONGO_CACHE_NEGATIVE_TTL_SECONDS', 15),
    cloneOnRead: boolean('MONGO_CACHE_CLONE_ON_READ', true),
    cloneOnWrite: boolean('MONGO_CACHE_CLONE_ON_WRITE', true),
  },

  validation: {
    enabled: boolean('MONGO_VALIDATOR_ENABLED', boolean('VALIDATOR_DATABASE', true)),
    required: boolean('MONGO_VALIDATOR_REQUIRED', false),
    binding: string('MONGO_VALIDATOR_BINDING', 'validator.manager'),
    extensionName: string('MONGO_VALIDATOR_EXTENSION', 'rawnode'),
    default: boolean('MONGO_VALIDATOR_DEFAULT', true),
  },

  context: {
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
- Relevant source-read environment keys: `APP_ENV`, `APP_NAME`, `DB_CONNECTION`, `MONGO_APP_NAME`, `MONGO_AUDIT_COLLECTION`, `MONGO_AUDIT_DATABASE`, `MONGO_AUDIT_ENABLED`, `MONGO_AUDIT_INCLUDE_VALUES`, `MONGO_AUDIT_KEY_ID`, `MONGO_AUDIT_MINIMUM_KEY_BYTES`, `MONGO_AUDIT_REDACT_FIELDS`, `MONGO_AUDIT_REQUIRED`, `MONGO_AUDIT_REQUIRE_TRANSACTION`, `MONGO_AUDIT_SECRET`, `MONGO_AUDIT_STATE_COLLECTION`, `MONGO_AUDIT_STREAM`, `MONGO_AUTH_TIMEOUT_MS`, `MONGO_BACKFILL_BATCH_SIZE`, `MONGO_BACKFILL_COLLECTION`, `MONGO_BACKFILL_HEARTBEAT_MS`, `MONGO_BACKFILL_LEASE_MS`, `MONGO_BIND_NAMESPACED_EXPORTS`, `MONGO_BOOT_CONCURRENCY`, `MONGO_BOOT_SUMMARY` and 183 more.

## Source-derived operational names

- **Errors:** `RAWMONGO_CONFIGURATION_ERROR`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:config/rawmongo.js` | No public symbol inferred; see source excerpt. | `73aeac62188a` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |
| `rawmongo:observability/flight-recorder.js` | `RawMongoFlightRecorder` | `37c0bc4a3587` |
| `rawmongo:public/observability.js` | `RawMongoCommand`, `RawMongoConsoleServiceProvider`, `RawMongoDoctorCommand`, `RawMongoFlightRecorder`, `RawMongoMakeMigrationCommand`, `RawMongoMakeSchemaCommand`, `RawMongoMetrics`, `RawMongoMigrateCommand` | `57cc0b370df9` |

## Related pages

- [Export Prometheus metrics](/docs/1.x/rawmongo/cookbook/production/export-prometheus-metrics)
- [Add readiness and liveness endpoints](/docs/1.x/rawmongo/cookbook/production/add-readiness-and-liveness-endpoints)

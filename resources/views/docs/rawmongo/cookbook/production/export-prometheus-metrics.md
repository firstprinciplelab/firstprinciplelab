---
id: "rawmongo-cookbook-production-export-prometheus-metrics"
title: "Export Prometheus metrics"
description: "Complete Export Prometheus metrics through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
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
# Export Prometheus metrics

Complete Export Prometheus metrics through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Cookbook  
> **Section:** Production Recipes  
> **Layer:** cookbook  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Cookbook pages solve one bounded task. Each recipe declares the layer, profile, topology, ownership, cleanup, expected result, and failure behavior so it can be copied without silently weakening correctness.

Within that architecture, **Export Prometheus metrics** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about export prometheus metrics. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { DEFAULT_BUCKETS, RawMongoMetrics, RawMongoCommand, RawMongoConsoleServiceProvider, RawMongoDoctorCommand, RawMongoFlightRecorder } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Production and Enterprise Operations

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/085-metrics/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { RawMongoMetrics } from '#rawmongo/observability';

export async function main() {
    const metrics = new RawMongoMetrics({ enabled: true, prefix: 'cookbook', maxSeries: 100 });
metrics.increment('commands_total', 1, { command: 'find' });
metrics.observe('command_duration_ms', 12, { command: 'find' });
const snapshot = metrics.snapshot();
const prometheus = metrics.prometheus();
assert.match(prometheus, /cookbook_commands_total/);
print('metrics', { snapshot, prometheus });
  }

  if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `DEFAULT_BUCKETS`, `RawMongoMetrics`, `RawMongoCommand`, `RawMongoConsoleServiceProvider`, `RawMongoDoctorCommand`, `RawMongoFlightRecorder`, `RawMongoMakeMigrationCommand`, `RawMongoMakeSchemaCommand`, `RawMongoMigrateCommand`, `RawMongoMigrationStatusCommand`, `RawMongoMigrationValidateCommand`, `RawMongoRefreshCommand`, `RawMongoRollbackCommand`, `RawMongoSchemaInspectCommand`, `RawMongoSchemaListCommand`, `RawMongoSchemaPlanCommand`, `RawMongoSchemaSyncCommand`, `RawMongoSchemaValidateCommand`.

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

- **Errors:** `RAWMONGO_CONFIGURATION_ERROR`, `RAWMONGO_METRICS_CARDINALITY_LIMIT`
- **Metrics:** `ambiguous_writes_total`, `change_stream_resume_failures_total`, `change_stream_resumes_total`, `command_duration_ms`, `command_retries_total`, `command_retry_delay_ms`, `commands_total`, `connections_closed_total`, `connections_created_total`, `cursor_getmore_total`, `cursors_closed_total`, `cursors_opened_total`, `gridfs_downloaded_bytes_total`, `gridfs_downloads_total`, `gridfs_uploaded_bytes_total`, `gridfs_uploads_total`, `heartbeat_duration_ms`, `heartbeat_failures_total`, `migrations_completed_total`, `migrations_failed_total`, `pool_checkout_duration_ms`, `pool_cleared_total`, `pool_waiting`, `post_commit_failures_total`

## Testing

```bash
node --check resources/docs/rawmongo/examples/085-metrics/index.js
node resources/docs/rawmongo/examples/085-metrics/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:config/rawmongo.js` | No public symbol inferred; see source excerpt. | `73aeac62188a` |
| `rawmongo:observability/metrics.js` | `DEFAULT_BUCKETS`, `RawMongoMetrics` | `fbf4ba987912` |
| `rawmongo:tools/check-exports.js` | No public symbol inferred; see source excerpt. | `1274fb4dafea` |
| `rawmongo:public/observability.js` | `RawMongoCommand`, `RawMongoConsoleServiceProvider`, `RawMongoDoctorCommand`, `RawMongoFlightRecorder`, `RawMongoMakeMigrationCommand`, `RawMongoMakeSchemaCommand`, `RawMongoMetrics`, `RawMongoMigrateCommand` | `57cc0b370df9` |

## Related pages

- [Configure deadlines](/docs/1.x/rawmongo/cookbook/production/configure-deadlines)
- [Inspect traces and the flight recorder](/docs/1.x/rawmongo/cookbook/production/inspect-traces-and-the-flight-recorder)

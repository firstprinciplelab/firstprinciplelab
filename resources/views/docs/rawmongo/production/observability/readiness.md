---
id: "rawmongo-production-observability-readiness"
title: "Readiness"
description: "Operate Readiness with bounded behavior, explicit guarantees, diagnostics, and recovery guidance."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "production"
group: "production-observability"
pageType: "operation"
layer: "operations"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/observability"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Readiness

Operate Readiness with bounded behavior, explicit guarantees, diagnostics, and recovery guidance.

> **Book:** Production & Operations  
> **Section:** Observability  
> **Layer:** production operations  
> **Page type:** `operation`  
> **Stability:** `public`

## What it is

Production operation requires explicit topology, consistency, capacity, security, observability, deployment, recovery, and shutdown decisions. Profiles strengthen defaults but never create server capabilities that the connected topology does not provide.

Within that architecture, **Readiness** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Treat this page as a runbook: establish preconditions, perform bounded actions, verify the outcome, and retain a rollback or recovery path.

Use this page when the application or operator needs to make a deliberate decision about readiness. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { DEFAULT_BUCKETS, RawMongoMetrics, RawMongoSpan, RawMongoSpanStatus, RawMongoTracer, RawMongoFlightRecorder } from '#rawmongo';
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

The mapped implementation exposes or defines these relevant symbols: `DEFAULT_BUCKETS`, `RawMongoMetrics`, `RawMongoSpan`, `RawMongoSpanStatus`, `RawMongoTracer`, `RawMongoFlightRecorder`.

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

- **Errors:** `RAWMONGO_METRICS_CARDINALITY_LIMIT`
- **Metrics:** `ambiguous_writes_total`, `change_stream_resume_failures_total`, `change_stream_resumes_total`, `command_duration_ms`, `command_retries_total`, `command_retry_delay_ms`, `commands_total`, `connections_closed_total`, `connections_created_total`, `cursor_getmore_total`, `cursors_closed_total`, `cursors_opened_total`, `gridfs_downloaded_bytes_total`, `gridfs_downloads_total`, `gridfs_uploaded_bytes_total`, `gridfs_uploads_total`, `heartbeat_duration_ms`, `heartbeat_failures_total`, `migrations_completed_total`, `migrations_failed_total`, `pool_checkout_duration_ms`, `pool_cleared_total`, `pool_waiting`, `post_commit_failures_total`

## Testing

```bash
node --check resources/docs/rawmongo/examples/086-health-and-readiness/index.js
node resources/docs/rawmongo/examples/086-health-and-readiness/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:observability/metrics.js` | `DEFAULT_BUCKETS`, `RawMongoMetrics` | `fbf4ba987912` |
| `rawmongo:observability/tracing.js` | `RawMongoSpan`, `RawMongoSpanStatus`, `RawMongoTracer` | `8c46d3f7fdc6` |
| `rawmongo:observability/flight-recorder.js` | `RawMongoFlightRecorder` | `37c0bc4a3587` |
| `rawmongo:observability/health.js` | No public symbol inferred; see source excerpt. | `f1a67172639a` |

## Related pages

- [Liveness](/docs/1.x/rawmongo/production/observability/liveness)
- [Deep Health Checks](/docs/1.x/rawmongo/production/observability/deep-health-checks)

---
id: "rawmongo-production-observability-spans-and-operation-phases"
title: "Spans and Operation Phases"
description: "Operate Spans and Operation Phases with bounded behavior, explicit guarantees, diagnostics, and recovery guidance."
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
# Spans and Operation Phases

Operate Spans and Operation Phases with bounded behavior, explicit guarantees, diagnostics, and recovery guidance.

> **Book:** Production & Operations  
> **Section:** Observability  
> **Layer:** production operations  
> **Page type:** `operation`  
> **Stability:** `public`

## What it is

Production operation requires explicit topology, consistency, capacity, security, observability, deployment, recovery, and shutdown decisions. Profiles strengthen defaults but never create server capabilities that the connected topology does not provide.

Within that architecture, **Spans and Operation Phases** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Treat this page as a runbook: establish preconditions, perform bounded actions, verify the outcome, and retain a rollback or recovery path.

Use this page when the application or operator needs to make a deliberate decision about spans and operation phases. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { DEFAULT_BUCKETS, RawMongoMetrics, RawMongoSpan, RawMongoSpanStatus, RawMongoTracer, RawMongoFlightRecorder } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `observability/metrics.js` and is included to show the current contract shape without inventing an API.

````js
/**
 * Low-cardinality metrics registry specialized for RawMongo. Every series is
 * admitted through one bounded cardinality policy so arbitrary labels can never
 * grow process memory without limit.
 */
export class RawMongoMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = options.prefix || 'rawmongo';
    this.createdAt = Date.now();
    this.maxInstruments = boundedInteger(options.maxInstruments, 1_000, 1);
    this.maxSeries = boundedInteger(options.maxSeries, 20_000, 1);
    this.maxSeriesPerInstrument = boundedInteger(options.maxSeriesPerInstrument, 2_000, 1);
    this.maxLabels = boundedInteger(options.maxLabels, 16, 0);
    this.maxLabelValueBytes = boundedInteger(options.maxLabelValueBytes, 256, 1);
    this.cardinalityPolicy = ['drop', 'error', 'coalesce'].includes(String(options.cardinalityPolicy))
      ? String(options.cardinalityPolicy)
      : 'drop';
    this.labelAllowlist = options.labelAllowlist ? new Set(options.labelAllowlist.map(String)) : null;
    this.commands = new Map();
    this.counters = new Map();
    this.gauges = new Map();
    this.histograms = new Map();
    this._instruments = new Set();
    this._series = new Set();
    this._seriesPerInstrument = new Map();
    this.stats = {
      admittedSeries: 0,
      rejectedSeries: 0,
      coalescedSeries: 0,
      rejectedInstruments: 0,
      truncatedLabels: 0,
      droppedLabels: 0,
    };
    this.pool = {
      checkedOut: 0, checkedIn: 0, created: 0, closed: 0, waitQueueTimeouts: 0,
      checkoutFailures: 0, totalCheckoutMs: 0, checkoutCount: 0, maxCheckoutMs: 0,
      available: 0, inUse: 0, connecting: 0, waiting: 0,
    };
  }

  _normalizeLabels(labels = {}) {
    const output = Object.create(null);
````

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

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:observability/metrics.js` | `DEFAULT_BUCKETS`, `RawMongoMetrics` | `fbf4ba987912` |
| `rawmongo:observability/tracing.js` | `RawMongoSpan`, `RawMongoSpanStatus`, `RawMongoTracer` | `8c46d3f7fdc6` |
| `rawmongo:observability/flight-recorder.js` | `RawMongoFlightRecorder` | `37c0bc4a3587` |
| `rawmongo:observability/health.js` | No public symbol inferred; see source excerpt. | `f1a67172639a` |

## Related pages

- [RawMongoTracer](/docs/1.x/rawmongo/production/observability/raw-mongo-tracer)
- [RawMongoFlightRecorder](/docs/1.x/rawmongo/production/observability/raw-mongo-flight-recorder)

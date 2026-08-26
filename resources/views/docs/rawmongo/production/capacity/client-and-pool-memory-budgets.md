---
id: "rawmongo-production-capacity-client-and-pool-memory-budgets"
title: "Client and Pool Memory Budgets"
description: "Operate Client and Pool Memory Budgets with bounded behavior, explicit guarantees, diagnostics, and recovery guidance."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "production"
group: "production-capacity"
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
# Client and Pool Memory Budgets

Operate Client and Pool Memory Budgets with bounded behavior, explicit guarantees, diagnostics, and recovery guidance.

> **Book:** Production & Operations  
> **Section:** Capacity & Reliability  
> **Layer:** production operations  
> **Page type:** `operation`  
> **Stability:** `public`

## What it is

Production operation requires explicit topology, consistency, capacity, security, observability, deployment, recovery, and shutdown decisions. Profiles strengthen defaults but never create server capabilities that the connected topology does not provide.

Within that architecture, **Client and Pool Memory Budgets** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Treat this page as a runbook: establish preconditions, perform bounded actions, verify the outcome, and retain a rollback or recovery path.

Use this page when the application or operator needs to make a deliberate decision about client and pool memory budgets. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Connection, ConnectionPool, RawMongoResourceBudgets, ResourceBudget, ResourceReservation, WaitQueue } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `core/pool.js` and is included to show the current contract shape without inventing an API.

````js
this.ready = false;
    this.state = 'idle';
    this.connecting = 0;
    this.generation = 0;
    this.resourceBudget = options.resourceBudget instanceof ResourceBudget
      ? options.resourceBudget
      : options.resourceBudgets?.child?.(`pool:${this.address}`, options.poolMemoryLimitBytes || options.clientMemoryLimitBytes);
    this.metrics = options.metrics || null;
    this._idlePruneTimer = null;
    this._connectPromise = null;
    this._closePromise = null;
    this._drainResolvers = new Set();
    this.hello = null;
    this.emit('connectionPoolCreated', this.snapshot());
  }

  connect(options = {}) {
    if (this.ready && !this.closed) return Promise.resolve(this);
    if (this._connectPromise) return this._connectPromise;
    if (this.closed || this.draining) return Promise.reject(new RawMongoPoolClosedError('Pool is closed or draining', { server: this.address }));
    this.state = 'connecting';
    this._connectPromise = (async () => {
      const initial = Math.max(1, this.minPoolSize);
      const connections = await Promise.all(Array.from({ length: Math.min(initial, this.maxConnecting) }, () => this._createConnection(options)));
      this.available.push(...connections);
      this.hello = connections[0]?.hello || null; this.ready = true; this.state = 'ready'; this._scheduleIdlePrune();
      this.emit('ready', this.snapshot()); this.emit('connectionPoolReady', this.snapshot());
      this._ensureMinimum();
      return this;
    })().catch((error) => { this.state = 'failed'; this._connectPromise = null; throw error; });
    this._connectPromise.catch(() => {});
    return this._connectPromise;
  }

  async acquire(options = {}) {
    if (this.closed || this.draining) throw new RawMongoPoolClosedError('Pool is closed or draining', { server: this.address });
    if (!this.ready && this._connectPromise) await this._connectPromise;
    const waitQueueTimeoutMS = options.waitQueueTimeoutMS ?? options.waitQueueTimeoutMs ?? this.waitQueueTimeoutMS;
    const suppliedDeadline = options.deadline instanceof Deadline ? options.deadline : null;
    const operationTimeoutMS = Number(options.timeoutMS ?? options.timeoutMs ?? 0);
    const queueTimeoutMS = Number(waitQueueTimeoutMS ?? 0);
    const effectiveTimeoutMS = operationTimeoutMS > 0 && queueTimeoutMS > 0
      ? Math.min(operationTimeoutMS, queueTimeoutMS)
      : operationTimeoutMS > 0 ? operationTimeoutMS : queueTimeoutMS;
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `Connection`, `ConnectionPool`, `RawMongoResourceBudgets`, `ResourceBudget`, `ResourceReservation`, `WaitQueue`, `AbstractCursor`, `AggregationCursor`, `CURSOR_STATES`, `FindCursor`.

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

- **Errors:** `RAWMONGO_CURSOR_BUSY`, `RAWMONGO_CURSOR_QUEUE_FULL`, `RAWMONGO_INBOUND_FRAME_BUDGET`, `RAWMONGO_INFLIGHT_LIMIT`, `RAWMONGO_OUTBOUND_MEMORY_BUDGET`, `RAWMONGO_RESOURCE_BUDGET_EXCEEDED`, `RAWMONGO_RESOURCE_BUDGET_INVALID`, `RAWMONGO_RESOURCE_BUDGET_LEAK`
- **Events:** `backpressure`, `close`, `commandResponse`, `connectionBackpressure`, `connectionCheckedIn`, `connectionCheckedOut`, `connectionCheckoutQueued`, `connectionClosed`, `connectionCreated`, `connectionError`, `connectionPoolCleared`, `connectionPoolClosed`, `connectionPoolCreated`, `connectionPoolReady`, `connectionReady`, `connectionWriteQueued`, `orphanResponse`, `ready`, `writeQueued`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:core/pool.js` | `Connection`, `ConnectionPool` | `cc8f1296c80f` |
| `rawmongo:core/resource-budget.js` | `RawMongoResourceBudgets`, `ResourceBudget`, `ResourceReservation` | `b81afcf1db02` |
| `rawmongo:core/wait-queue.js` | `WaitQueue` | `6dd46892d21f` |
| `rawmongo:driver/cursor.js` | `AbstractCursor`, `AggregationCursor`, `CURSOR_STATES`, `FindCursor` | `56244d994eb9` |

## Related pages

- [In-Flight Request Limits](/docs/1.x/rawmongo/production/capacity/in-flight-request-limits)
- [Inbound Frame Admission](/docs/1.x/rawmongo/production/capacity/inbound-frame-admission)

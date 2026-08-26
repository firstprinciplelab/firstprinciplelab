---
id: "rawmongo-production-capacity-cursor-memory-limits"
title: "Cursor Memory Limits"
description: "Operate Cursor Memory Limits with bounded behavior, explicit guarantees, diagnostics, and recovery guidance."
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
# Cursor Memory Limits

Operate Cursor Memory Limits with bounded behavior, explicit guarantees, diagnostics, and recovery guidance.

> **Book:** Production & Operations  
> **Section:** Capacity & Reliability  
> **Layer:** production operations  
> **Page type:** `operation`  
> **Stability:** `public`

## What it is

Production operation requires explicit topology, consistency, capacity, security, observability, deployment, recovery, and shutdown decisions. Profiles strengthen defaults but never create server capabilities that the connected topology does not provide.

Within that architecture, **Cursor Memory Limits** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Treat this page as a runbook: establish preconditions, perform bounded actions, verify the outcome, and retain a rollback or recovery path.

Use this page when the application or operator needs to make a deliberate decision about cursor memory limits. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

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
if (this.inUse.size > 0) return;
    for (const resolve of this._drainResolvers) resolve();
    this._drainResolvers.clear();
  }

  snapshot() {
    return { host: this.host, port: this.port, socketPath: this.socketPath, address: this.address, state: this.state, minPoolSize: this.minPoolSize, maxPoolSize: this.maxPoolSize, maxConnecting: this.maxConnecting, available: this.available.length, inUse: this.inUse.size, connecting: this.connecting, pending: this.waitQueue.count((waiter) => !waiter.done), waitQueue: this.waitQueue.snapshot(), closed: this.closed, draining: this.draining, ready: this.ready, generation: this.generation, memoryBudget: this.resourceBudget?.snapshot?.() || null, hello: this.hello ? { maxWireVersion: this.hello.maxWireVersion, minWireVersion: this.hello.minWireVersion, isWritablePrimary: this.hello.isWritablePrimary, secondary: this.hello.secondary, msg: this.hello.msg } : null };
  }
  health() { const snapshot = this.snapshot(); return { ok: !this.closed && this.ready, saturated: snapshot.inUse + snapshot.connecting >= snapshot.maxPoolSize && snapshot.available === 0, ...snapshot }; }

  _checkout(connection, startedAt) {
    if (!connection || connection.isDestroyed || connection.generation !== this.generation) throw new RawMongoConnectionError('Attempted to check out a stale MongoDB connection', { server: this.address, phase: 'poolCheckout' });
    this.inUse.add(connection); connection.lastUsedAt = Date.now(); const waitMs = now() - startedAt;
    this.metrics?.recordPool?.('checkedOut'); this.metrics?.recordPool?.('checkoutMs', waitMs);
    this.emit('connectionCheckedOut', { connectionId: connection.id, server: this.address, waitMs, pool: this.snapshot() }); return connection;
  }
  _takeAvailable() {
    while (this.available.length) { const connection = this.available.pop(); if (!connection || connection.isDestroyed || connection.generation !== this.generation) { connection?.destroy(); continue; } if (this._isIdleExpired(connection) && this._totalConnections() > this.minPoolSize) { connection.destroy(); continue; } return connection; }
    return null;
  }
  _isIdleExpired(connection) { return this.maxIdleTimeMS > 0 && connection.lastUsedAt && Date.now() - connection.lastUsedAt > this.maxIdleTimeMS; }
  _totalConnections() { return this.available.length + this.inUse.size + this.connecting; }
  _canCreate() { return !this.closed && !this.draining && this.connecting < this.maxConnecting && this._totalConnections() < this.maxPoolSize; }

  _enqueueAcquire(startedAt, options = {}) {
    if (this.waitQueue.length >= this.maxWaitQueueSize) return Promise.reject(new RawMongoPoolTimeoutError('MongoDB pool wait queue capacity exceeded', { server: this.address, details: this.snapshot() }));
    const deadline = options.deadline instanceof Deadline ? options.deadline : Deadline.from(options, this.waitQueueTimeoutMS);
    return new Promise((resolve, reject) => {
      const waiter = { startedAt, resolve, reject, deadline, timer: null, abortHandler: null, done: false };
      const remaining = deadline.remainingMS();
      if (deadline.signal?.aborted) {
        this._rejectWaiter(waiter, new RawMongoAbortError('Connection pool checkout aborted', { phase: 'poolCheckout', server: this.address, delivery: 'notAdmitted' }));
        return;
      }
      if (deadline.finite && remaining <= 0) {
        this._rejectWaiter(waiter, new RawMongoPoolTimeoutError('Connection pool wait queue deadline expired', { server: this.address, details: this.snapshot() }));
        return;
      }
      if (remaining > 0) {
        waiter.timer = setTimeout(() => {
          this._removeWaiter(waiter);
          this.metrics?.recordPool?.('waitQueueTimeouts');
          this._rejectWaiter(waiter, new RawMongoPoolTimeoutError(`Connection pool wait queue timeout after ${remaining}ms`, { server: this.address, details: this.snapshot() }));
        }, remaining);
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

- [Outbound Backpressure](/docs/1.x/rawmongo/production/capacity/outbound-backpressure)
- [GridFS Concurrency](/docs/1.x/rawmongo/production/capacity/grid-fs-concurrency)

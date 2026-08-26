---
id: "rawmongo-production-capacity-retry-policy"
title: "Retry Policy"
description: "Operate Retry Policy with bounded behavior, explicit guarantees, diagnostics, and recovery guidance."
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
# Retry Policy

Operate Retry Policy with bounded behavior, explicit guarantees, diagnostics, and recovery guidance.

> **Book:** Production & Operations  
> **Section:** Capacity & Reliability  
> **Layer:** production operations  
> **Page type:** `operation`  
> **Stability:** `public`

## What it is

Production operation requires explicit topology, consistency, capacity, security, observability, deployment, recovery, and shutdown decisions. Profiles strengthen defaults but never create server capabilities that the connected topology does not provide.

Within that architecture, **Retry Policy** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Treat this page as a runbook: establish preconditions, perform bounded actions, verify the outcome, and retain a rollback or recovery path.

Use this page when the application or operator needs to make a deliberate decision about retry policy. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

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
this._rejectWaiter(waiter, new RawMongoPoolClosedError('Pool closed while creating a connection', { server: this.address }));
        } else if (waiter.done) {
          created.lastUsedAt = Date.now();
          this.available.push(created);
        } else this._resolveWaiter(waiter, created);
        this._drainWaitQueue();
      }).catch((error) => { this.metrics?.recordPool?.('checkoutFailures'); this._rejectWaiter(waiter, normalizeMongoError(error, { server: this.address, retryable: true })); this._drainWaitQueue(); }); continue; }
      this.waitQueue.prepend(waiter); return;
    }
  }

  async _createConnection(options = {}) {
    if (this.closed || this.draining) throw new RawMongoPoolClosedError('Pool is closed or draining', { server: this.address });
    this.connecting++; const id = this.connectionId++;
    const connection = new Connection({ ...this.options, resourceBudget: this.resourceBudget, id, host: this.host, port: this.port, socketPath: this.socketPath, address: this.address, generation: this.generation });
    connection.on('close', () => { this.inUse.delete(connection); this._notifyDrainWaiters(); const index = this.available.indexOf(connection); if (index >= 0) this.available.splice(index, 1); this.metrics?.recordPool?.('closed'); this.emit('connectionClosed', { connectionId: connection.id, server: this.address, pool: this.snapshot() }); this._drainWaitQueue(); this._ensureMinimum(); });
    connection.on('error', (error) => safeEmit(this, 'error', error));
    connection.on('connectionError', (error) => this.emit('connectionError', error));
    connection.on('backpressure', (info) => this.emit('connectionBackpressure', info));
    connection.on('writeQueued', (info) => this.emit('connectionWriteQueued', info));
    try {
      this.emit('connectionCreated', { connectionId: id, server: this.address, pool: this.snapshot() });
      await connection.connect(options); this.hello ||= connection.hello; this.metrics?.recordPool?.('created');
      this.emit('connectionReady', { connectionId: id, server: this.address, roundTripTimeMS: connection.roundTripTimeMS, pool: this.snapshot() });
      return connection;
    } catch (error) { connection.destroy(error); throw new RawMongoConnectionError(error?.message || 'Connection creation failed', { cause: error, server: this.address, phase: error?.phase || 'connect' }); }
    finally { this.connecting--; }
  }
  _ensureMinimum() {
    if (this.closed || this.draining || !this.ready) return;
    while (this._totalConnections() < this.minPoolSize && this._canCreate()) this._createConnection().then((connection) => { if (this.closed) connection.destroy(); else this.available.push(connection); this._drainWaitQueue(); }).catch((error) => safeEmit(this, 'error', error));
  }
  _scheduleIdlePrune() {
    if (this.maxIdleTimeMS <= 0 || this.closed) return;
    if (this._idlePruneTimer) clearTimeout(this._idlePruneTimer);
    this._idlePruneTimer = setTimeout(() => { this._pruneIdle(); this._scheduleIdlePrune(); }, Math.max(1000, Math.min(this.maxIdleTimeMS, 30_000))); this._idlePruneTimer.unref?.();
  }
  _pruneIdle() {
    if (this.closed || this.maxIdleTimeMS <= 0) return;
    const keep = [];
    for (const connection of this.available) { if (keep.length + this.inUse.size < this.minPoolSize || !this._isIdleExpired(connection)) keep.push(connection); else connection.destroy(); }
    this.available = keep; this._ensureMinimum();
  }
  async [Symbol.asyncDispose]() { await this.close(); }
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `Connection`, `ConnectionPool`, `RawMongoResourceBudgets`, `ResourceBudget`, `ResourceReservation`, `WaitQueue`, `AbstractCursor`, `AggregationCursor`, `CURSOR_STATES`, `FindCursor`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- A database acknowledgement is authoritative and may not be replayed because later cache, codec, observer, tracing, or callback work failed.
- One operation should consume one absolute deadline and one retry budget across selection, checkout, delivery, server wait, and retry backoff.
- Retry decisions must consult command classification and delivery state, not only an error message.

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

- [Cancellation Policy](/docs/1.x/rawmongo/production/capacity/cancellation-policy)
- [Unknown Outcomes](/docs/1.x/rawmongo/production/capacity/unknown-outcomes)

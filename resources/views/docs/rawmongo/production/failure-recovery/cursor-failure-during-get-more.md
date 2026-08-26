---
id: "rawmongo-production-failure-recovery-cursor-failure-during-get-more"
title: "Cursor Failure during `getMore`"
description: "Operate Cursor Failure during `getMore` with bounded behavior, explicit guarantees, diagnostics, and recovery guidance."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "production"
group: "production-failure"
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
# Cursor Failure during `getMore`

Operate Cursor Failure during `getMore` with bounded behavior, explicit guarantees, diagnostics, and recovery guidance.

> **Book:** Production & Operations  
> **Section:** Failure Injection & Recovery  
> **Layer:** production operations  
> **Page type:** `operation`  
> **Stability:** `public`

## What it is

Production operation requires explicit topology, consistency, capacity, security, observability, deployment, recovery, and shutdown decisions. Profiles strengthen defaults but never create server capabilities that the connected topology does not provide.

Within that architecture, **Cursor Failure during `getMore`** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Treat this page as a runbook: establish preconditions, perform bounded actions, verify the outcome, and retain a rollback or recovery path.

Use this page when the application or operator needs to make a deliberate decision about cursor failure during `getmore`. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { FakeClock, MemoryCollection, MemoryCursor, MemoryDb, MemoryMongoClient, ScriptedConnection } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `testing/index.js` and is included to show the current contract shape without inventing an API.

````js
return new MemoryCursor(values);
  }
  async collections() { return Array.from(this._collections.values()); }
  async dropDatabase() { this._collections.clear(); return { ok: 1 }; }
  async command(command) {
    if (command.ping) return { ok: 1 };
    if (command.listCollections) return { ok: 1, cursor: { id: 0, ns: `${this.databaseName}.$cmd.listCollections`, firstBatch: await this.listCollections(command.filter || {}).toArray() } };
    if (command.create) { await this.createCollection(command.create); return { ok: 1 }; }
    if (command.drop) { await this.dropCollection(command.drop); return { ok: 1 }; }
    return { ok: 1 };
  }
}

class MemorySession {
  constructor(client) { this.client = client; this.inTransaction = false; this._afterCommit = []; this._afterRollback = []; }
  startTransaction() { this.inTransaction = true; return this; }
  afterCommit(callback) { this._afterCommit.push(callback); return this; }
  afterRollback(callback) { this._afterRollback.push(callback); return this; }
  async commitTransaction() { this.inTransaction = false; for (const callback of this._afterCommit.splice(0)) await callback(); return { ok: 1 }; }
  async abortTransaction() { this.inTransaction = false; for (const callback of this._afterRollback.splice(0)) await callback(); return { ok: 1 }; }
  async withTransaction(callback) { this.startTransaction(); try { const value = await callback(this); await this.commitTransaction(); return value; } catch (error) { await this.abortTransaction(); throw error; } }
  async endSession() { if (this.inTransaction) await this.abortTransaction(); }
}

export class MemoryMongoClient extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = { profile: 'testing', ...options };
    this.s = { connected: false, defaultDb: options.defaultDb || 'test' };
    this._databases = new Map();
  }
  async connect() { this.s.connected = true; this.emit('open', this); return this; }
  db(name = this.s.defaultDb) { if (!this._databases.has(name)) this._databases.set(name, new MemoryDb(this, name)); return this._databases.get(name); }
  startSession() { return new MemorySession(this); }
  async withSession(callback) { const session = this.startSession(); try { return await callback(session); } finally { await session.endSession(); } }
  async executeCommand(dbName, command) { return this.db(dbName).command(command); }
  capabilities() { return Object.freeze({ sessions: true, transactions: true, retryableWrites: false, topologyType: 'Memory' }); }
  async close() { this.s.connected = false; this.emit('close'); }
  async [Symbol.asyncDispose]() { await this.close(); }
}

export class ScriptedConnection extends EventEmitter {
  constructor(responses = []) { super(); this.responses = responses.slice(); this.commands = []; this.id = 'scripted'; this.address = 'scripted:0'; this.isReady = true; }
  enqueue(...responses) { this.responses.push(...responses); return this; }
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `FakeClock`, `MemoryCollection`, `MemoryCursor`, `MemoryDb`, `MemoryMongoClient`, `ScriptedConnection`, `applyUpdate`, `matchesFilter`, `DeliveryState`, `withDelivery`, `writeWasAttempted`, `OperationExecutor`, `DurableBackfillJob`.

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

- **Errors:** `RAWMONGO_BACKFILL_CHECKPOINT_STALLED`, `RAWMONGO_BACKFILL_FAILED`, `RAWMONGO_BACKFILL_FENCE_STALE`, `RAWMONGO_BACKFILL_PAUSED`, `RAWMONGO_BACKFILL_VERIFICATION_FAILED`
- **Events:** `close`, `observerError`, `open`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:testing/index.js` | `FakeClock`, `MemoryCollection`, `MemoryCursor`, `MemoryDb`, `MemoryMongoClient`, `ScriptedConnection`, `applyUpdate`, `matchesFilter` | `39918a6f58ec` |
| `rawmongo:operation/delivery.js` | `DeliveryState`, `withDelivery`, `writeWasAttempted` | `d40b5bd8f864` |
| `rawmongo:operations/executor.js` | `OperationExecutor` | `a388feab85b8` |
| `rawmongo:migration/backfill-job.js` | `DurableBackfillJob` | `ce4eaaafc3d5` |

## Related pages

- [Change Stream Resume Failure](/docs/1.x/rawmongo/production/failure-recovery/change-stream-resume-failure)
- [GridFS Interrupted Upload](/docs/1.x/rawmongo/production/failure-recovery/grid-fs-interrupted-upload)

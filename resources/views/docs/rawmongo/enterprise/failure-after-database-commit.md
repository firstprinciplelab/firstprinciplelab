---
id: "rawmongo-enterprise-failure-after-database-commit"
title: "Failure after Database Commit"
description: "Understand Failure after Database Commit within Enterprise Persistence, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "enterprise"
group: "enterprise"
pageType: "concept"
layer: "enterprise"
stability: "public"
contentStatus: published
topology: ["replica-set", "sharded"]
capabilities: ["transactions"]
imports: ["#rawmongo", "#rawmongo/orm"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Failure after Database Commit

Understand Failure after Database Commit within Enterprise Persistence, including topology, correctness, failure, and production behavior.

> **Book:** Enterprise Persistence  
> **Section:** Enterprise Persistence  
> **Layer:** enterprise persistence coordination  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

Enterprise persistence coordinates aggregate state across transactions, Unit of Work, domain events, outbox records, audit chains, cache invalidation, and post-commit work. A confirmed database commit is authoritative even when later application work fails.

Within that architecture, **Failure after Database Commit** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about failure after database commit. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `replica-set`, `sharded`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: `transactions`

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { AuditTrail, DomainEvent, OutboxDispatcher, OutboxLeaseLostError, UnitOfWork, UnitOfWorkCapacityError } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `orm/unit-of-work.js` and is included to show the current contract shape without inventing an API.

````js
for (const cb of this.afterCommitCallbacks.splice(0)) await cb(this);
        this.afterRollbackCallbacks.length = 0;
      }, { name: 'rawmongo.unit-of-work.commit', policy: options.postCommitPolicy || this.options.postCommitPolicy || 'propagate' });
      session.afterRollback(async () => {
        this.state = 'rolledBack';
        for (const cb of this.afterRollbackCallbacks.splice(0)) await cb(this);
        this.afterCommitCallbacks.length = 0;
      }, { name: 'rawmongo.unit-of-work.rollback', policy: options.postRollbackPolicy || this.options.postRollbackPolicy || 'isolate' });
      return runMongoContext({ ...(getMongoContext() || {}), unitOfWork: this, session }, async () => {
        const result = await callback(this, session);
        await this.flush({ ...options, session });
        return result;
      });
    }, options);
  }

  async run(callback, options = {}) {
    if (options.transaction === true) return this.transaction(callback, options);
    return runMongoContext({ ...(getMongoContext() || {}), unitOfWork: this, session: this.session }, async () => {
      const result = await callback(this);
      if (options.autoFlush !== false) await this.flush(options);
      return result;
    });
  }

  _collectModelEvents(model) {
    const events = model?.releaseEvents?.() || model?.pullDomainEvents?.() || [];
    for (const event of events) this.events.push(event instanceof DomainEvent ? event : new DomainEvent(event.name || event.event, event.payload || event.data, {
      ...event,
      aggregateType: event.aggregateType || model.constructor.name,
      aggregateId: event.aggregateId ?? model._doc?._id,
    }));
  }

  _collectAudit(model, action, before, after) {
    if (!this.auditTrail) return;
    this.auditRecords.push(this.auditTrail.createRecord(
      model,
      action,
      before == null ? null : deepClone(before),
      after == null ? null : deepClone(after),
    ));
  }
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `AuditTrail`, `DomainEvent`, `OutboxDispatcher`, `OutboxLeaseLostError`, `UnitOfWork`, `UnitOfWorkCapacityError`, `createUnitOfWork`, `currentUnitOfWork`, `RAWMONGO_AUDIT_GENESIS_HASH`, `RawMongoAuditChain`, `RawMongoAuditChainConflictError`, `RawMongoAuditLedger`, `RawMongoAuditVerificationError`, `PostAcknowledgementCoordinator`, `UpgradeRawMongoEnterpriseControlPlane`.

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

- **Errors:** `RAWMONGO_AUDIT_CHAIN_CONFLICT`, `RAWMONGO_AUDIT_CHAIN_INVALID`, `RAWMONGO_AUDIT_TRANSACTION_REQUIRED`, `RAWMONGO_OUTBOX_HANDLER_MISSING`, `RAWMONGO_OUTBOX_LEASE_LOST`, `RAWMONGO_OUTBOX_PAYLOAD_LIMIT`, `RAWMONGO_UNIT_OF_WORK_CAPACITY`, `RAWMONGO_UNIT_OF_WORK_IDENTITY_CONFLICT`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/unit-of-work.js` | `AuditTrail`, `DomainEvent`, `OutboxDispatcher`, `OutboxLeaseLostError`, `UnitOfWork`, `UnitOfWorkCapacityError`, `createUnitOfWork`, `currentUnitOfWork` | `d73f89c00356` |
| `rawmongo:orm/audit-chain.js` | `RAWMONGO_AUDIT_GENESIS_HASH`, `RawMongoAuditChain`, `RawMongoAuditChainConflictError`, `RawMongoAuditLedger`, `RawMongoAuditVerificationError` | `2a990c4df1f0` |
| `rawmongo:operations/post-ack.js` | `PostAcknowledgementCoordinator` | `9849dabc822f` |
| `rawmongo:database/migrations/20260804000000_upgrade_rawmongo_enterprise_control_plane.js` | `UpgradeRawMongoEnterpriseControlPlane` | `dc6c700751a9` |

## Related pages

- [Transactional Audit and Outbox](/docs/1.x/rawmongo/enterprise/transactional-audit-and-outbox)
- [Failure before Database Commit](/docs/1.x/rawmongo/enterprise/failure-before-database-commit)

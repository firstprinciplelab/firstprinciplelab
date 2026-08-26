---
id: "rawmongo-cookbook-enterprise-run-a-transaction"
title: "Run a transaction"
description: "Complete Run a transaction through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "cookbook"
group: "cookbook-enterprise"
pageType: "how-to"
layer: "cookbook"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/orm"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Run a transaction

Complete Run a transaction through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Cookbook  
> **Section:** Transaction & Enterprise Recipes  
> **Layer:** cookbook  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Cookbook pages solve one bounded task. Each recipe declares the layer, profile, topology, ownership, cleanup, expected result, and failure behavior so it can be copied without silently weakening correctness.

Within that architecture, **Run a transaction** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about run a transaction. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { ClientSession, STATES, AuditTrail, DomainEvent, OutboxDispatcher, OutboxLeaseLostError } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `driver/session.js` and is included to show the current contract shape without inventing an API.

````js
const result = await runMongoContext({ ...ambient, session: this, deadline }, () => fn(this, { attempt }));
        await this.commitTransaction({ ...options, deadline });
        return result;
      } catch (error) {
        lastError = error;
        // A post-commit failure represents a committed transaction and must
        // never re-run the transaction callback.
        if (error?.committed === true || this.transactionState === STATES.COMMITTED) throw error;
        if (this.inTransaction) await this.abortTransaction({ deadline }).catch(() => {});
        const errorLabelSet = labels(error);
        if (errorLabelSet.includes('UnknownTransactionCommitResult')) {
          throw normalizeMongoError(error, { commandName: 'commitTransaction' });
        }
        const retryableTransaction = errorLabelSet.includes('TransientTransactionError') || isRetryableMongoError(error);
        if (attempt >= retries || !retryableTransaction) {
          throw normalizeMongoError(error, { commandName: 'transaction' });
        }
      }
    }
    throw normalizeMongoError(lastError, { commandName: 'transaction' });
  }

  async endSession(options = {}) {
    if (this._endPromise) return this._endPromise;
    if (this.hasEnded) return;
    this._endPromise = this._endSession(options).finally(() => { this._endPromise = null; });
    return this._endPromise;
  }

  async _endSession(options = {}) {
    if (this.hasEnded) return;
    if (this.inTransaction) await this.abortTransaction(options).catch(() => {});
    this.hasEnded = true;
    this.unpin();
    this.client?._activeSessions?.delete?.(this);

    const compatCommand = options.command === true
      || (options.command !== false && this.explicit && this.client?.options?.profile === 'compat');
    if (compatCommand && this.client?.connected) {
      this.serverSession.dirty = true;
      this.client?._sessionPool?.discard?.(this.serverSession);
      await this.client.executeCommand('admin', { endSessions: [this.id] }, {
        session: null,
        retry: false,
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `ClientSession`, `STATES`, `AuditTrail`, `DomainEvent`, `OutboxDispatcher`, `OutboxLeaseLostError`, `UnitOfWork`, `UnitOfWorkCapacityError`, `createUnitOfWork`, `currentUnitOfWork`, `RAWMONGO_AUDIT_GENESIS_HASH`, `RawMongoAuditChain`, `RawMongoAuditChainConflictError`, `RawMongoAuditLedger`, `RawMongoAuditVerificationError`, `AbstractCursor`, `Admin`, `AggregationCursor`.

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

- **Errors:** `RAWMONGO_AUDIT_CHAIN_CONFLICT`, `RAWMONGO_AUDIT_CHAIN_INVALID`, `RAWMONGO_AUDIT_TRANSACTION_REQUIRED`, `RAWMONGO_OUTBOX_HANDLER_MISSING`, `RAWMONGO_OUTBOX_LEASE_LOST`, `RAWMONGO_OUTBOX_PAYLOAD_LIMIT`, `RAWMONGO_POST_ROLLBACK_ERROR`, `RAWMONGO_UNIT_OF_WORK_CAPACITY`, `RAWMONGO_UNIT_OF_WORK_IDENTITY_CONFLICT`
- **Events:** `observerError`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:driver/session.js` | `ClientSession`, `STATES` | `f03a67ad9a89` |
| `rawmongo:orm/unit-of-work.js` | `AuditTrail`, `DomainEvent`, `OutboxDispatcher`, `OutboxLeaseLostError`, `UnitOfWork`, `UnitOfWorkCapacityError`, `createUnitOfWork`, `currentUnitOfWork` | `d73f89c00356` |
| `rawmongo:orm/audit-chain.js` | `RAWMONGO_AUDIT_GENESIS_HASH`, `RawMongoAuditChain`, `RawMongoAuditChainConflictError`, `RawMongoAuditLedger`, `RawMongoAuditVerificationError` | `2a990c4df1f0` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |

## Related pages

- [Diagnose stale cache entries](/docs/1.x/rawmongo/cookbook/cache/diagnose-stale-cache-entries)
- [Recover from commit ambiguity](/docs/1.x/rawmongo/cookbook/enterprise/recover-from-commit-ambiguity)

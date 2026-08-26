---
id: "rawmongo-enterprise"
title: "Enterprise Persistence Overview"
description: "Understand Enterprise Persistence Overview within Enterprise Persistence, including topology, correctness, failure, and production behavior."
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
# Enterprise Persistence Overview

Enterprise persistence begins where one database call is no longer the complete correctness boundary. RawMongo coordinates aggregate state, transactions, identity maps, domain events, outbox records, audit evidence, cache invalidation, post-commit actions, bounded workers, and recovery without hiding the underlying MongoDB outcome.

## Requirements and topology

Identity maps, aggregate tracking, capacity controls, and local domain-event collection can operate without a database transaction. Atomic application state plus outbox or audit records requires a transaction-capable replica set or supported sharded deployment. Durable dispatchers additionally require the enterprise control-plane collections, their indexes, stable tenant context, lease/fencing policy, idempotent handlers, and deterministic shutdown.

## Core contracts

```js
import {
  UnitOfWork,
  DomainEvent,
  AuditTrail,
  OutboxDispatcher,
  RawMongoAuditLedger,
} from '#rawmongo/enterprise';
```

| Contract | Responsibility |
| --- | --- |
| `UnitOfWork` | Track aggregate instances, transaction/session ownership, capacity, flush planning, callbacks, events, audit, and outbox coordination |
| Identity map | Keep one in-memory aggregate identity per Unit of Work scope and prevent contradictory duplicate instances |
| `DomainEvent` | Represent an aggregate event collected during the transaction boundary |
| `AuditTrail` / audit ledger | Record structured or tamper-evident evidence with redaction and integrity metadata |
| `OutboxDispatcher` | Claim, fence, retry, dead-letter, and publish durable post-commit work |
| Post-ack coordinator | Run cache, codec, observer, and callback work outside the database retry loop |

## Commit model

```text
validate application intent
→ begin/borrow session and transaction
→ persist aggregate mutations
→ persist required audit and outbox records
→ confirm database commit
→ mark committed/acknowledged
→ release or unpin transactional resources
→ run or dispatch post-commit work
→ reconcile durable failures independently
```

A confirmed database commit remains authoritative. Cache invalidation, result conversion, metrics, observers, event notification, or an application callback may fail after commit, but that failure may not replay the database mutation or transaction body.

## Capacity and ownership

A Unit of Work can retain an identity map, tracked models, mutation plans, events, audit records, and outbox records. Production limits must bound entity count and estimated bytes. Long-running workflows should checkpoint, flush, detach, or clear state rather than treating one Unit of Work as an unbounded process cache.

Transaction ownership must be explicit. A Unit of Work that creates a session/transaction is responsible for commit, rollback, and cleanup. A Unit of Work borrowing an existing session must not independently close or commit resources owned by its caller.

## Failure classes

Enterprise recovery distinguishes:

- failure before admission or before database commit;
- server rejection;
- transient transaction failure;
- unknown commit result;
- confirmed commit followed by post-commit failure;
- outbox lease loss or stale fencing token;
- audit-chain conflict or verification failure;
- worker exhaustion and dead-letter transition.

Each class has a different replay and reconciliation rule. Preserve operation, transaction, aggregate, tenant, correlation, delivery, and lease evidence.

## Start here

Continue with [Unit of Work](/docs/1.x/rawmongo/enterprise/unit-of-work), [Domain Events](/docs/1.x/rawmongo/enterprise/domain-events), [Outbox Dispatcher](/docs/1.x/rawmongo/enterprise/outbox-dispatcher), and [Audit Chain and Ledger](/docs/1.x/rawmongo/enterprise/audit-chain-and-ledger).

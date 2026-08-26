---
id: "rawmongo-reliability-post-acknowledgement-coordination"
title: "Post-Acknowledgement Coordination"
description: "Understand Post-Acknowledgement Coordination within Operation Runtime & Reliability, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "reliability"
group: "reliability"
pageType: "concept"
layer: "operation-runtime"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Post-Acknowledgement Coordination

RawMongo separates the database command from work that runs after the server outcome is authoritative. Cache invalidation, result codecs, observers, metrics, tracing, audit publication, domain-event dispatch, and application callbacks can fail after a write or transaction committed. Those failures must never send the database command back through the retry loop.

## Requirements and topology

The boundary applies on every topology. A transaction-capable replica set or supported sharded deployment is required when application state, outbox, and audit records must commit atomically. Non-transactional acknowledged writes still use the same post-acknowledgement rule.

## Required invariant

> Once RawMongo marks an operation acknowledged or a transaction committed, any later failure may change the application result, but it may not cause the database operation to execute again.

The operation ledger records `committed: true`, `delivery: "acknowledged"`, and a post-ack phase before running follow-up actions.

## Coordinator

```js
import { PostAcknowledgementCoordinator } from '#rawmongo/core';

const coordinator = new PostAcknowledgementCoordinator({
  policy: 'collect',
  events,
  metrics,
  recorder,
});

const result = await coordinator.run(
  acknowledgedResult,
  operationContext,
  [
    {
      kind: 'cache',
      policy: 'collect',
      run: async () => cache.invalidate(['articles']),
    },
    {
      kind: 'observer',
      policy: 'isolate',
      run: async () => observers.notify('article:published'),
    },
  ],
);
```

## Policies

| Policy | Behavior |
| --- | --- |
| `propagate` | Throw the structured post-commit failure immediately while preserving `committed: true` |
| `collect` | Return the database result plus a `postCommit.failures` collection |
| `isolate` | Record/emit the failure and return the committed database result |

An individual action may choose a policy stronger or weaker than the coordinator default.

## Structured errors

The coordinator maps failures to focused error types:

- `RawMongoCacheInvalidationError`
- `RawMongoResultCodecError`
- `RawMongoObserverError`
- `RawMongoPostCommitError`
- `RawMongoPostDeliveryError`
- `RawMongoPostCommitAggregateError`

A committed post-ack error carries operation, correlation, trace, tenant, command, database, server, retry-history, delivery, and database-outcome metadata. Application code can therefore report the follow-up failure without lying about the database result.

## Transaction callbacks

Transaction commit and post-commit callbacks are separate outcomes. After MongoDB confirms commit, mark the transaction committed first, unpin/release resources according to the session contract, and then run callbacks. A callback exception is not a failed commit and must not replay the transaction body.

Prefer a transactional outbox when follow-up work must survive process failure. The transaction stores the durable work record; an idempotent fenced dispatcher handles delivery after commit.

## Testing

Inject failures into cache, codec, observer, metrics, callback, and outbox-notification actions after an acknowledged write. Assert:

1. the database command executes once;
2. delivery remains `acknowledged`;
3. `committed` remains true;
4. the error type identifies the failed post-ack action;
5. the retry budget is not consumed by post-commit processing;
6. durable follow-up work can be reconciled independently.

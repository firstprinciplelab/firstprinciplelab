---
id: "rawmongo-reliability-delivery-states"
title: "Delivery States"
description: "Understand Delivery States within Operation Runtime & Reliability, including topology, correctness, failure, and production behavior."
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
# Delivery States

RawMongo records what it knows about an operation’s path from admission to server outcome. This is more precise than classifying every thrown error as simply “failed.” Delivery state is part of the recovery contract for writes, retries, transactions, outbox handlers, migrations, and application error translation.

## Requirements and topology

Delivery semantics apply to every topology. A replica set or sharded deployment can enable retryable and transactional workflows, but topology strength does not make an uncertain non-idempotent write safe to duplicate. Recovery must combine delivery state with command classification, session/transaction state, write concern, application idempotency, and reconciliation evidence.

## Canonical states

```js
import { DeliveryState } from '#rawmongo/core';

console.log(DeliveryState);
```

| State | What RawMongo knows | Safe default response |
| --- | --- | --- |
| `notAdmitted` | The operation did not enter the delivery path | Correct the local/admission failure; retry only under the normal policy |
| `queued` | The operation was admitted to a bounded connection queue | Cancellation/removal may still prevent delivery; inspect the final error metadata |
| `written` | Bytes were handed to the socket write path | The server may receive the command; do not infer non-execution from a later disconnect |
| `possiblyExecuted` | Delivery crossed an outcome-sensitive boundary without authoritative acknowledgement | Reconcile before repeating a non-idempotent mutation |
| `serverRejected` | A server response rejected the command | Use the server error and command policy; do not treat it as a network uncertainty |
| `acknowledged` | MongoDB acknowledged the command result | Never rerun the database command because later cache, codec, observer, or callback work failed |
| `outcomeUnknown` | RawMongo cannot prove whether the database outcome committed | Reconcile using application identity, transaction state, audit/outbox evidence, or an operator procedure |

## Write-attempt detection

```js
import {
  DeliveryState,
  writeWasAttempted,
} from '#rawmongo/core';

writeWasAttempted(DeliveryState.NOT_ADMITTED); // false
writeWasAttempted(DeliveryState.WRITTEN);      // true
writeWasAttempted(DeliveryState.ACKNOWLEDGED); // true
```

`writeWasAttempted()` intentionally returns true for server rejection and uncertain states because bytes crossed the write-attempt boundary. It is not an idempotency decision by itself.

## The hard retry boundary

The operation execution record prohibits retry after acknowledgement, possible execution, or unknown outcome. An operation may retry only while the execution ledger remains in a retryable pre-boundary state and the command/retry budget allows it.

```text
created
→ preAdmission
→ serverSelection
→ poolCheckout
→ wireDelivery
→ serverResult
→ acknowledged
→ postAck
→ completed
```

Once `acknowledged` is recorded, the database outcome is authoritative even if the operation later ends in an application-visible post-commit error.

## Recovery rule

```js
function recoveryClass(error) {
  switch (error?.delivery) {
    case 'notAdmitted':
      return 'safe-to-reconsider-under-command-policy';
    case 'serverRejected':
      return 'fix-or-handle-server-rejection';
    case 'acknowledged':
      return 'database-committed-handle-post-commit-failure';
    case 'written':
    case 'possiblyExecuted':
    case 'outcomeUnknown':
      return 'reconcile-before-replay';
    default:
      return 'inspect-operation-phase-and-cause';
  }
}
```

Production code should preserve `operationId`, `commandName`, phase, delivery, committed state, selected server, retry history, correlation/trace identity, and the original cause when translating an error.

## Testing

Test state transitions directly with `OperationExecutionRecord`, then use `ScriptedConnection` or live failure injection to exercise disconnect-before-write, disconnect-during-write, disconnect-after-write, server rejection, acknowledgement followed by post-commit failure, and transaction commit ambiguity. The test must assert that an acknowledged operation cannot re-enter the retry loop.

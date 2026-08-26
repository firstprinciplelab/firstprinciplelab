---
title: Live Actions
description: Explicit actions, middleware, acknowledgements, scheduling, and idempotency.
toc: true
tocDepth: 3
---

# Live Actions

Actions are closed by default in production.

```js
static explicitActions = true;
static actions = {
  save: action(),
};
```

## Delivery states

```text
notAdmitted
queued
written
possiblyExecuted
serverRejected
acknowledged
outcomeUnknown
```

A timeout is not proof that an operation failed. The operation journal and server ledger reconcile outcome-unknown work after reconnect.

## Scheduling

Actions for one component are serialized. Independent components may run concurrently within configured bounds.

# Payment Operations Runbook

## Pre-deployment

- Verify no credentials exist in source or build artifacts.
- Run `npm run check`, `npm test`, and `npm run ci:zero-deps`.
- Run database migrations and verify indexes.
- Confirm idempotency, ledger, webhook inbox, and outbox use durable drivers.
- Confirm current and previous webhook secrets are deployed.
- Confirm system clocks are synchronized.
- Confirm queue consumers and outbox dispatchers are active.
- Confirm metrics scraping and alerts.

## Required alerts

- provider error and timeout rate,
- ambiguous write count,
- idempotency conflict and wait-timeout count,
- circuit-open state,
- queue depth, oldest job age, and rejections,
- webhook signature failures, duplicates, failures, and dead events,
- ledger append failures or integrity mismatch,
- outbox backlog,
- reconciliation mismatches,
- store health failures.

## Ambiguous payment outcome

1. Stop automatic retries without the same idempotency key.
2. Locate the operation by tenant, operation ID, idempotency hash, and provider request ID.
3. Query the provider using the idempotency reference or provider object ID.
4. Reconcile local state and append a correction event; do not mutate ledger history.
5. Notify support only after status is authoritative.

## Webhook backlog

1. Verify provider signature failures are not caused by secret rotation or body mutation.
2. Check queue and inbox store health.
3. Scale consumers without changing event IDs.
4. Replay failed records through the webhook replay function.
5. Move permanently failing records to dead state with the failure reason retained.

## Provider outage

1. Observe circuit state and provider status page through approved operations channels.
2. Continue accepting only flows that can be durably queued and safely communicated to users.
3. Do not automatically send an uncertain write to another provider.
4. Resume through idempotent replay after service recovery.

## Ledger integrity failure

1. Freeze financial reporting from the affected ledger scope.
2. Preserve storage snapshots and audit logs.
3. Run `payment:ledger:verify` per tenant.
4. Compare provider settlement records and transaction store data.
5. Repair by appending compensating/correction entries; never rewrite historical hashes in place.

## Graceful shutdown

Stop admission, drain or durably retain queue work, flush the outbox, close provider transports, close stores, and then terminate the process. Use the manager’s `close()` lifecycle rather than abrupt socket destruction.

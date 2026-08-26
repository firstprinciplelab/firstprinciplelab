# Operations and Incident Response

## Readiness

Run `payment doctor --strict --json` and `payment health --json`. Enterprise deployments should have no missing-secret issue and no memory-store warning for financial truth.

## Ambiguous provider failures

Do not manually repeat a write immediately. Search provider state using the operation ID, provider request ID, and idempotency key hash. Reconciliation can compare local and remote status. Resolve the transaction before retrying without the original idempotency key.

## Queue incidents

Inspect stream depth, oldest job age, retries, and dead-letter count. Restore the dependency, restart consumers, and replay dead jobs through the canonical manager so idempotency remains active.

## Webhook incidents

Check signature failures separately from handler failures. Signature failures indicate configuration, body parsing, clock, or hostile traffic. Handler failures remain in the inbox for retry/replay.

## Ledger incidents

Run `payment ledger:verify`. A hash or sequence mismatch is an integrity incident. Preserve the affected data, stop mutation, compare database backups and provider exports, and reconcile before restoring writes.

## Shutdown

Stop accepting new HTTP work, abort/stop durable workers, drain accepted memory jobs, flush the outbox, close providers and HTTP agents, then close database and Redis clients at the application layer.

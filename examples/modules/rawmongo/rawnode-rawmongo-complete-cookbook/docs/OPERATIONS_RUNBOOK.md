# RawMongo Operational Runbook

## High pool wait or checkout timeout

1. Inspect `mongo:health --deep`, `mongo:connections`, metrics and flight recorder.
2. Determine whether demand, leaked cursors/sessions, slow server execution or too-small per-process pools caused saturation.
3. Do not immediately raise pool size without calculating the multi-process server connection budget.
4. Reduce unbounded concurrency, close leaked consumers, and validate indexes/query plans.

## Primary stepdown or topology churn

1. Confirm server-selection and topology events.
2. Allow retryable reads/writes only under the command descriptor, shared deadline and delivery state.
3. For `outcomeUnknown`, reconcile by idempotency key/document/audit state.
4. Confirm the new primary before declaring readiness restored.

## Audit verification failure

1. Stop mutation paths that require audit.
2. Preserve the suspect records and trusted head/checkpoint.
3. Run `mongo:audit:verify` with a bounded range.
4. Determine whether the record, chain head, key selection or ordering changed.
5. Do not rewrite evidence in place.

## Outbox backlog

1. Run `mongo:outbox:status` and inspect leases/dead letters.
2. Verify handler availability, lease renewal and retry delay.
3. Reclaim only expired leases; fencing prevents stale workers from completing.
4. Replay dead letters only with an idempotent handler and an operator reason.

## Migration or backfill owner lost

1. Inspect lease expiration, owner and fence.
2. Confirm the previous process is stopped or fenced.
3. Resume from the durable checkpoint with the new token.
4. Verify already-processed ranges before activation.

## Change stream stopped

1. Inspect terminal versus resumable error classification.
2. Resume from the persisted token/checkpoint within configured attempts.
3. On history loss, rebuild the projection from an authoritative snapshot plus a new stream boundary.
4. Never silently continue with a missing event interval.

## GridFS interrupted upload

1. Identify file metadata and chunk ownership.
2. Run orphan inspection/repair in dry-run mode.
3. Delete only proven incomplete/orphan chunks under an explicit destructive intent.
4. Verify download integrity before publishing the file.

## Latency regression

1. Compare p50/p95/p99, pool wait, server selection, server execution, decode, hydration and post-commit phases.
2. Run explain-plan analysis on representative operations.
3. Compare BSON profile, document size, pool size and observability settings against the baseline.
4. Reproduce with `benchmarks/run.mjs`; do not infer a framework comparison from local microbenchmarks.

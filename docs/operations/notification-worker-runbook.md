# First Principle Lab Notification Worker Runbook

## Purpose

Operate the durable notification outbox worker for Publication, Research, RawNode release, and institutional identity events.

## Required production configuration

```text
FPL_NOTIFICATIONS_DRIVER=rawmongo
FPL_NOTIFICATIONS_REQUIRE_TRANSACTIONS=true
FPL_NOTIFICATION_WORKER_AUTOSTART=false
FPL_NOTIFICATION_WORKER_LEASE_MS=30000
FPL_NOTIFICATION_WORKER_HEARTBEAT_MS=10000
FPL_NOTIFICATION_MAX_ATTEMPTS=8
FPL_NOTIFICATIONS_CSRF_SECRET=<purpose-specific secret>
FPL_IDENTITY_CONTEXT_MODULE=<application context module>
```

Mail remains optional until RawNode Mail is intentionally configured:

```text
FPL_NOTIFICATIONS_MAIL_ENABLED=false
```

## Migration

```bash
node raw mongo:migrate
```

## Diagnostics

```bash
node scripts/notification-worker-doctor.mjs
```

## Start a dedicated worker

```bash
node scripts/notification-worker.mjs
```

Use one or more separately supervised worker processes. Do not start one worker in every HTTP cluster worker unless that is an explicit capacity decision.

## Graceful shutdown

Send `SIGTERM`. The worker stops claiming new records, releases its loop, and waits for in-flight operations to finish or lose their leases safely.

## Drain during maintenance

```bash
node scripts/notification-outbox-drain.mjs --max-batches 1000
```

## Investigate dead letters

Run the doctor and inspect both `workflow_outbox` and `fpl_identity_outbox` where status is `dead-letter` or `DEAD_LETTER`. Preserve the error, attempt count, event identity, aggregate, correlation ID, and source revision. Replay requires an explicit operational decision; never change status blindly.

## Privacy rules

Email, push, and logs must contain minimal descriptions such as “A review requires your attention.” They must not contain client identity, private evidence, security findings, reviewer comments, or cross-organization counts.

# First Principle Lab Notification Outbox Operations Runbook

## Purpose

Operate, diagnose, recover, and maintain the durable notification outbox without bypassing First Principle Lab identity, authorization, audit, privacy, or workflow authority.

## Process topology

Recommended production processes:

```text
RawNode HTTP workers
→ serve public and authenticated requests

RawNode notification workers
→ claim and deliver outbox records

RawMongo
→ workflow outbox, identity outbox, notifications, worker heartbeats, and operations audit
```

Do not rely on worker autostart in every HTTP process unless that topology has been capacity-tested and intentionally approved.

## Required production configuration

```text
FPL_NOTIFICATIONS_DRIVER=rawmongo
FPL_NOTIFICATIONS_REQUIRE_TRANSACTIONS=true
FPL_NOTIFICATION_WORKER_AUTOSTART=false

FPL_NOTIFICATION_WORKER_POLL_MS=500
FPL_NOTIFICATION_WORKER_BATCH_SIZE=50
FPL_NOTIFICATION_WORKER_CONCURRENCY=8
FPL_NOTIFICATION_WORKER_LEASE_MS=30000
FPL_NOTIFICATION_WORKER_HEARTBEAT_MS=10000

FPL_NOTIFICATION_WORKER_HEALTH_ENABLED=true
FPL_NOTIFICATION_WORKER_HEALTH_REQUIRED=true
FPL_NOTIFICATION_WORKER_HEALTH_PERSIST_MS=10000
FPL_NOTIFICATION_WORKER_HEALTH_TTL_MS=90000

FPL_NOTIFICATION_MAX_ATTEMPTS=8
FPL_NOTIFICATION_RETRY_BASE_MS=1000
FPL_NOTIFICATION_RETRY_MAX_MS=900000
FPL_NOTIFICATION_RETRY_JITTER=0.2

FPL_NOTIFICATIONS_CSRF_SECRET=<purpose-specific-secret>
FPL_IDENTITY_CONTEXT_MODULE=<application-context-module>
```

## Migration

```bash
node raw mongo:migrate
```

Verify these collections and indexes:

```text
fpl_notifications
fpl_notification_deliveries
fpl_notification_preferences
fpl_notification_workers
fpl_notification_operations_audit
workflow_outbox
fpl_identity_outbox
```

## Start the worker

```bash
node scripts/notification-worker.mjs
```

The process should be supervised by the RawNode process manager, PM2, systemd, or another approved process owner.

## Worker health

```bash
node scripts/notification-worker-health.mjs
```

Exit codes:

```text
0  HEALTHY
1  DEGRADED
2  UNHEALTHY
```

Inspect the authenticated workspace:

```text
/workspace/notifications/operations
/workspace/notifications/operations/health
```

## Worker doctor

```bash
node scripts/notification-worker-doctor.mjs
```

The doctor validates configuration, source bindings, required channel availability, lease/heartbeat ratios, operations persistence, and current health evidence.

## Queue-depth or age alert

1. Confirm a live worker heartbeat.
2. Inspect source-specific state counts.
3. Inspect the oldest pending age.
4. Check for expired processing leases.
5. Confirm RawMongo availability and transaction health.
6. Confirm recipient resolution is not repeatedly failing.
7. Inspect retry and dead-letter growth.
8. Avoid increasing concurrency before identifying the limiting resource.

## Stalled lease

A processing record whose lease has expired is reclaimable. Do not edit it manually.

1. Confirm the former worker is stopped or unreachable.
2. Start or retain a healthy worker.
3. Allow the normal claim query to reclaim the record.
4. Confirm the fencing token increments.
5. Confirm the former owner cannot complete the record.
6. Preserve the worker and source diagnostics in the incident record.

## Dead-letter inspection

```text
/workspace/notifications/dead-letters
/workspace/notifications/dead-letters/{source}/{record}
```

The UI intentionally exposes safe metadata, failure summary, and payload key names—not raw payload values.

## Governed replay

CLI:

```bash
node scripts/notification-dead-letter-replay.mjs \
  --source workflow-publication \
  --id <record-id> \
  --reason "The underlying delivery defect was corrected and verified before this replay." \
  --apply
```

Workspace replay requires:

```text
notifications.dead-letter.replay
recent authentication
valid CSRF proof
expected updated-at value
reason
```

Do not replay when:

- the underlying defect is still present;
- the recipient is no longer authorized;
- the event is no longer relevant;
- replay would violate an updated workflow or privacy rule;
- the replay limit is exhausted.

## Retention

Dry run:

```bash
node scripts/notification-outbox-maintain.mjs
```

Apply:

```bash
node scripts/notification-outbox-maintain.mjs \
  --apply \
  --reason "Delivered outbox records exceeded the approved retention period and were verified as no longer operationally required."
```

Delivered records are eligible according to configuration. Dead-letter deletion remains disabled unless separately approved.

## Controlled drain

```bash
node scripts/notification-outbox-drain.mjs --batches 100
```

Use drain mode for maintenance or controlled recovery, not as the normal long-running worker topology.

## Contention validation

```bash
node scripts/notification-worker-contention.mjs --messages 10000
```

Acceptance:

```text
Unique delivered count equals message count
Delivered source count equals message count
No duplicate-delivery error
No processing records remain
```

## Soak validation

```bash
node scripts/notification-worker-soak.mjs \
  --messages 100000 \
  --concurrency 16
```

Preserve:

```text
Elapsed time
Messages per second
Processing p50/p95/p99
End-to-end p50/p95/p99
Event-loop delay from process monitoring
CPU
Memory
RawMongo operation rate
Retry and lease-loss counts
```

## Graceful shutdown

Send `SIGTERM` and confirm:

```text
No new claims begin
Heartbeat timer stops
In-flight work completes or safely loses its lease
Final stopped heartbeat persists
Process exits under supervision
```

## Dead-letter retention and incident evidence

Dead-letter records should be retained long enough to support:

```text
Failure analysis
Recipient-authority review
Delivery-policy review
Incident response
Regression testing
Recovery evidence
```

A dead-letter purge requires separate approval, configuration, reason, and audit.

## Backup and restore

Notification collections, workflow and identity outboxes, worker operations audit, and preferences must be included in institutional backup scope.

After restore, verify:

```text
Pending records remain pending
Dead letters remain inspectable
Notification read state is preserved according to policy
Preferences remain actor-scoped
Operations audit is present
Worker heartbeats are treated as ephemeral and may expire normally
```

## Incident escalation

Escalate when:

```text
No worker heartbeat exists beyond the critical window
Pending age exceeds the critical threshold
Dead-letter growth is sustained
Lease-loss rate rises unexpectedly
Unauthorized recipient resolution is observed
Notification content includes restricted data
Replay or retention audit is missing
RawMongo transactions cannot be guaranteed
```

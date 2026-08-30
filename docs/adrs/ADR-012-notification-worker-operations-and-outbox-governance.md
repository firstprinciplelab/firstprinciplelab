# ADR-012 — Notification Worker Operations and Outbox Governance

| Field | Value |
|---|---|
| Status | Accepted implementation decision |
| Version | 1.0.0 |
| Date | 2026-08-28 |
| Scope | First Principle Lab notification outbox operations |
| Supersedes | None |
| Depends on | ADR-011 durable outbox, notifications, and role-aware work queues |

## Context

First Principle Lab already records workflow and identity events transactionally and delivers them through a durable notification worker. That establishes reliable asynchronous delivery, but production operation also requires explicit answers to these questions:

- Is at least one worker alive and current?
- How old is the oldest pending record?
- Are any claim leases stalled?
- How deep are pending, retry, and dead-letter queues?
- What are processing and end-to-end delivery latency distributions?
- How may a dead-letter record be replayed without bypassing institutional authority?
- Which delivered records may be removed, when, and with what audit evidence?
- Can multiple workers contend safely under the existing lease and fencing contract?

A worker without operations and recovery controls is implemented but not governable.

## Decision

First Principle Lab will keep notification worker operations inside the modular monolith and add an application-level operations boundary with the following contracts.

### Worker health

Every running worker persists a bounded heartbeat record containing:

```text
Owner identity
Process and host identity
State
Start and stop time
Last loop, claim, delivery, and error time
Configuration summary
Bounded counters
Fixed-bucket processing latency
Fixed-bucket end-to-end latency
Expiry time
```

Health is derived from heartbeats plus source diagnostics. No worker may claim health merely from process-local state.

### Queue health

Each source must report:

```text
Total records
State counts
Due records
Expired leases
Oldest pending record and age
Oldest dead-letter record and age
```

Health thresholds are configuration, not hardcoded marketing claims. The resulting state is `HEALTHY`, `DEGRADED`, or `UNHEALTHY`.

### Dead-letter replay

Replay is a governed mutation. It requires:

```text
Authenticated actor
Explicit replay permission
Recent authentication at the HTTP boundary
Valid CSRF proof
Dead-letter status
Expected updated-at value
Written reason
Replay-count limit
Durable audit record
```

Replay resets delivery attempts and schedules the record for retry. It does not mutate the original domain event or delete the prior dead-letter evidence.

### Retention

Retention is dry-run by default. Applied retention requires an explicit reason and audit record.

Delivered records may be purged after their approved retention period. Dead-letter removal remains disabled by default and requires separate configuration because dead letters are failure evidence.

### Ownership and fencing

Claims continue to use:

```text
Record ID
Owner
Fence
Lease expiry
```

Every completion, retry, renewal, and dead-letter operation must match the current owner and fence. A stale worker cannot finalize a reclaimed record.

### Operations surface

Authenticated workspace routes expose:

```text
Worker and source health
Dead-letter list
Sanitized dead-letter detail
Governed replay
Retention dry run and apply
Operations audit history
```

No raw payload values are rendered. Only safe metadata and approved payload key names are exposed.

### Production topology

HTTP workers and notification workers are independently supervised. Worker autostart in every HTTP process is not the default production topology.

## Alternatives considered

### External queue platform immediately

Rejected for the current phase. The existing RawMongo outbox, transaction boundary, leases, fencing, and retries already satisfy the present application requirements without adding an external dependency or distributed service.

### Manual database edits for replay

Rejected. They bypass actor authority, expected-version checks, reason capture, audit, and replay limits.

### Unbounded latency samples

Rejected. They create process memory growth. Fixed-bucket histograms preserve useful quantiles with bounded storage.

### Delete dead letters automatically

Rejected as a default. Dead letters are operational evidence and may be required for investigation, governance, and recovery.

## Consequences

Positive:

- worker availability and queue pressure become observable;
- stalled claims can be detected;
- replay and retention become authorized and auditable;
- multi-worker operation remains safe;
- latency statistics remain bounded;
- dead-letter content remains privacy-safe in the workspace.

Costs:

- additional RawMongo collections and indexes;
- heartbeat writes from each worker;
- an operations role and permissions;
- explicit retention governance;
- deployment-level soak and contention testing.

## Invariants

1. A stale owner cannot complete a reclaimed record.
2. Dead-letter replay never occurs without authorization, reason, CSRF, and audit.
3. Dead-letter payload values are not exposed by the operations UI.
4. Retention is dry-run unless explicitly applied.
5. Dead-letter removal is disabled by default.
6. Worker metrics use bounded memory.
7. Health is based on durable heartbeat and source evidence.
8. The notification worker remains asynchronous; HTTP correctness does not depend on immediate delivery.
9. Public pages and SDSPA navigation remain outside this operational boundary.
10. No external npm dependency is introduced.

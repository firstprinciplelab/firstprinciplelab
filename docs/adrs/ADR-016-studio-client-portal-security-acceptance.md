# ADR-016 — Studio and Client Portal Security Acceptance

## Status

Accepted for implementation as First Principle Lab v0.12.1.

## Context

v0.12.0 introduced one Studio engagement authority with an internal workspace and a strict Client
Portal projection. Before adding file delivery or broader Studio capabilities, the real application
must prove organization isolation, durable client actions, optimistic concurrency, CSRF binding,
audit, outbox delivery, restart durability, and recovery readiness.

## Decision

1. Every client mutation carries an engagement version and idempotency key.
2. Client action CSRF is bound to the submitted engagement version so a legitimate retry can be
   reconciled without authorizing a different operation.
3. Messages, reviews, approvals, and support cases create deterministic records, client-safe audit,
   and minimal outbox events.
4. Approved client decisions advance the shared Studio workflow through `client_approve`; no
   parallel state-update path is permitted.
5. Client-visible history is an allowlisted projection of client-visible records and audit.
6. Commissioning uses two independent client organizations and produces integrity-addressed
   evidence.
7. Restart and recovery are release gates, not optional documentation exercises.

## Consequences

- Client action retries do not duplicate records, audit, or outbox entries.
- A stale engagement version is rejected.
- The outbox does not contain client message bodies.
- Another client receives no engagement record, title, count, or projection metadata.
- Live environment acceptance remains required before production activation.

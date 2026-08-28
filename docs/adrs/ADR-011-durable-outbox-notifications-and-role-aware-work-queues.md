# ADR-011 — Durable Outbox, Notifications, and Role-Aware Work Queues

- **Status:** Accepted implementation authority
- **Version:** 1.0.0
- **Date:** 2026-08-28
- **Scope:** First Principle Lab application

## Decision

First Principle Lab will deliver institutional notifications from committed workflow and identity outbox records. A separately owned worker claims records with leases and fencing tokens, resolves recipients through organization membership and institutional roles, applies event-specific notification policies, writes durable in-app notifications, optionally dispatches privacy-safe RawNode Events and Mail messages, and then marks the source outbox record delivered.

Work queues remain domain-aware. The unified queue aggregates only workflow instances and tasks that the authenticated actor may read under the Publication, Research, or RawNode Technology authority. It must not expose inaccessible domains, records, counts, or notifications.

## Invariants

1. A notification is derived from a committed governed event, never from an uncommitted controller side effect.
2. Source outbox records are claimed through expiring leases with monotonically increasing fencing tokens.
3. Duplicate delivery is constrained by deterministic recipient/channel keys and unique indexes.
4. Required-channel failure causes retry or dead-letter; optional-channel failure does not undo durable in-app delivery.
5. Email and other preview channels use minimal content and never include restricted evidence or review comments.
6. Static workspace operation does not depend on WebSocket, Live, or another persistent connection.
7. Production uses RawMongo for notification and outbox authority; memory drivers are test/development only.
8. Worker shutdown is graceful and bounded.
9. Dead-letter records are retained for investigation and explicit replay governance.
10. Public projections and public navigation remain unaffected.

## Consequences

The platform gains durable asynchronous delivery without introducing a microservice estate. Multiple worker processes may operate safely under lease/fence authority. Notifications can later gain additional channels or a realtime queue refresh without changing workflow correctness.

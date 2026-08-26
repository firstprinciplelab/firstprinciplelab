---
id: "rawmongo-production"
title: "Production & Enterprise Operations"
description: "Operate Production & Enterprise Operations with bounded behavior, explicit guarantees, diagnostics, and recovery guidance."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "production"
group: "production-profiles"
pageType: "operation"
layer: "operations"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Production & Enterprise Operations

A production RawMongo deployment is defined by explicit, tested answers to topology, consistency, capacity, security, observability, schema evolution, failure recovery, compatibility, and shutdown questions. A process that can execute `ping` is not automatically production-ready.

## Requirements and topology

Certify the application against the exact standalone, replica-set, sharded, or load-balanced topology it will use. Validate TLS, authentication, negotiated server capabilities, read and write concerns, retry behavior, transactions, change streams, failover, pool pressure, message sizes, schema state, and graceful shutdown. Offline source and documentation checks do not replace live topology integration tests.

## Minimum operating contract

- select `production` or a deliberately reviewed hardened override;
- validate topology and wire compatibility during startup;
- expose separate liveness, readiness, and deep diagnostic checks;
- bound pool size, connecting work, wait queues, in-flight operations, inbound/outbound bytes, cursors, GridFS concurrency, caches, metrics cardinality, traces, and recorders;
- configure explicit deadlines, cancellation, retry budgets, and unknown-outcome reconciliation;
- protect credentials, TLS material, URI/command logs, tenant context, encrypted fields, and destructive operations;
- gate schema manifests, migrations, online phases, and backfills;
- drain traffic and close every owned resource within a shutdown deadline.

## Startup order

```text
load secrets and configuration
→ validate profile and connection definitions
→ compile/freeze registries and manifests
→ initialize required observability/security integrations
→ connect required eager connections
→ verify topology and health
→ verify schema/deployment barriers
→ mark ready
```

Lazy optional connections may remain disconnected, but readiness must not report success for a connection required by accepted traffic.

## Capacity model

Capacity must be budgeted hierarchically across client, topology, pool, connection, operation, cursor, GridFS, cache, and worker layers. Increasing one local limit can multiply process-wide memory and MongoDB connection pressure. Measure throughput together with tail latency, event-loop delay, RSS, external buffer memory, allocation rate, pool wait, selection time, decode/hydration time, and cancellation/shutdown latency.

## Observability

Use bounded metrics for aggregate trends, tracing for operation timelines, and the flight recorder for recent redacted evidence. Avoid unbounded labels such as operation IDs, arbitrary tenant IDs, full namespaces, raw error messages, or user-controlled values. Health should distinguish:

- **liveness:** the runtime is internally alive;
- **readiness:** required workload can currently be admitted;
- **deep health:** active topology, schema, and operational diagnostics.

## Failure recovery

Run controlled tests for disconnects before/during/after write, primary stepdown, selection and checkout timeout, pool clear, transaction commit ambiguity, post-commit failure, cursor failure, change-stream resume/history loss, GridFS interruption, migration lock loss, stale fencing, backfill worker loss, cache invalidation failure, outbox/audit failure, and tenant-context loss.

Recovery must preserve delivery state and committed status. A confirmed write or transaction is never replayed because post-commit processing failed.

## Release gate

A release is ready only when compatibility surface checks, import/consumer tests, source syntax, zero-dependency checks, available type declarations, offline tests, live topology tests, examples, migrations, manifests, performance gates, security posture, operational runbooks, and rollback procedures pass or are explicitly recorded as unavailable with an owner.

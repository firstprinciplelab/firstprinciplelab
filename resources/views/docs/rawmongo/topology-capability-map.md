---
id: "rawmongo-topology-capability-map"
title: "Topology Capability Map"
description: "Build Topology Capability Map through supported, topology-aware RawMongo contracts."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "start"
group: "start"
pageType: "tutorial"
layer: "overview"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Topology Capability Map

RawMongo discovers and selects servers through its topology runtime, but the connected MongoDB deployment remains the authority for capabilities. Treat this page as a preflight map, not as a promise created by configuration.

## Requirements and topology

Certify every production feature against the same topology class, server configuration, TLS/authentication mode, concerns, and failure conditions used in production. A profile can enable retry policy or strict validation only when the negotiated topology supports the underlying MongoDB behavior.

## Capability map

| Capability | Standalone | Replica set | Sharded deployment | Load-balanced deployment |
| --- | --- | --- | --- | --- |
| Basic CRUD and aggregation | Yes | Yes | Yes | Deployment-dependent routing supported by RawMongo |
| Sessions | Server capability required | Yes when advertised | Yes when advertised | Service-id and pinning rules apply |
| Multi-document transactions | No | Required baseline | Supported only when deployment advertises it | Capability and pinning must be verified |
| Retryable reads/writes | Command and server capability dependent | Typical production target | Capability dependent | Capability dependent |
| Change streams | No | Yes when supported | Yes when supported | Verify deployment support |
| Primary/secondary read preference | Not meaningful as a replica choice | Yes | Routed through topology rules | Verify provider semantics |
| Stepdown/failover testing | Not applicable | Required for HA certification | Required for shard/cluster certification | Provider-specific certification required |

## Runtime evidence

After `connect()`, inspect the client’s capability and topology diagnostics rather than inferring support from a URI string alone. Production readiness should verify:

- compatible negotiated wire versions;
- expected topology type and server descriptions;
- session timeout/capability data;
- selected read/write concerns;
- retry behavior for representative commands;
- transaction and change-stream behavior where required;
- pool readiness and bounded resource budgets.

## Guardrails

- Do not run a transaction tutorial against a standalone server and interpret failure as an ORM problem.
- Do not assume `retryWrites: true` makes an arbitrary application mutation idempotent.
- Do not expose readiness until required topology and schema gates pass.
- Do not certify failover without actually interrupting or stepping down the production-equivalent topology.
- Preserve `outcomeUnknown` and commit-ambiguity evidence for reconciliation.

## Testing matrix

Maintain separate integration URIs for standalone CRUD, replica-set transactions/change streams, sharded behavior, TLS/authentication, and any load-balanced provider. An absent URI should produce an explicit skipped gate, not a simulated success.

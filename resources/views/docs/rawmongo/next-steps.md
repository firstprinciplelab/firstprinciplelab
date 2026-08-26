---
id: "rawmongo-next-steps"
title: "Where to Go Next"
description: "Build Where to Go Next through supported, topology-aware RawMongo contracts."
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
# Where to Go Next

RawMongo is intentionally progressive. Start with the smallest layer that owns the problem, then move deeper when correctness or operational requirements cross that layer’s boundary.

## Requirements and topology

Standalone MongoDB is sufficient for the first CRUD and many ORM guides. Use a replica set or supported sharded deployment before following transaction, retryable-write, resumable change-stream, atomic outbox/audit, online migration, and high-availability recovery paths.

## Learning paths

### Application developer

1. [Learn RawMongo](/docs/1.x/rawmongo/learn/article-platform)
2. [Native Driver](/docs/1.x/rawmongo/driver)
3. [ORM & Application Data Layer](/docs/1.x/rawmongo/orm)
4. [Relations](/docs/1.x/rawmongo/relations/relation-overview)
5. [Validation](/docs/1.x/rawmongo/validator)
6. [Framework Integration](/docs/1.x/rawmongo/integrations)

### Correctness and enterprise architecture

1. [Operation Runtime & Reliability](/docs/1.x/rawmongo/reliability)
2. [Delivery States](/docs/1.x/rawmongo/reliability/delivery-states)
3. [Transactions](/docs/1.x/rawmongo/session/transactions/transaction-requirements)
4. [Enterprise Persistence](/docs/1.x/rawmongo/enterprise)
5. [Outbox, Audit, and Recovery](/docs/1.x/rawmongo/enterprise/outbox-dispatcher)
6. [Schema & Migrations](/docs/1.x/rawmongo/schema-migrations)

### Operator and platform engineer

1. [Production & Enterprise Operations](/docs/1.x/rawmongo/production)
2. [Topology](/docs/1.x/rawmongo/production/topology/standalone-deployment)
3. [Capacity and Backpressure](/docs/1.x/rawmongo/production/capacity/pool-sizing)
4. [Observability](/docs/1.x/rawmongo/production/observability/raw-mongo-metrics)
5. [Failure Recovery](/docs/1.x/rawmongo/production/failure-recovery/network-failure-before-write)
6. [Data Studio](/docs/1.x/rawmongo/data-studio)

### Maintainer

1. [Internal Architecture](/docs/1.x/rawmongo/internals)
2. [Generated Reference](/docs/1.x/rawmongo/reference)
3. [Public Import Map](/docs/1.x/rawmongo/reference/imports)
4. [Compatibility and Deprecation](/docs/1.x/rawmongo/reference/compatibility-and-deprecation-reference)

## Keep these invariants

Whichever path you choose, keep connection ownership explicit, propagate deadlines and cancellation, bound queues and bytes, preserve structured errors and delivery states, validate topology capabilities, keep tenant identity structural, separate database commit from post-commit work, and close every owned resource.

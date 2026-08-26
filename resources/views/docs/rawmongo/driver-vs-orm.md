---
id: "rawmongo-driver-vs-orm"
title: "Driver API vs ORM API"
description: "Build Driver API vs ORM API through supported, topology-aware RawMongo contracts."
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
# Driver API vs ORM API

RawMongo does not force one persistence style. The native driver and ORM share the same BSON runtime, topology, pools, operation context, deadlines, delivery states, errors, metrics, tracing, and shutdown model. They differ in the application contract layered above those primitives.

## Requirements and topology

Choosing the ORM does not create stronger MongoDB guarantees, and choosing the driver does not bypass RawMongo’s operation runtime. Transactions still require a transaction-capable topology, retry decisions still depend on command classification and delivery state, and every owned resource still needs deterministic cleanup.

## Comparison

| Concern | Native driver | ORM |
| --- | --- | --- |
| Primary surface | `MongoClient`, `Db`, `Collection`, cursors | `Model`, `QueryBuilder`, repositories, relations |
| Result style | Native operation/cursor results | Hydrated models and fluent terminal operations |
| Schema meaning | MongoDB documents and collection validators | Model field/cast/assignment/serialization contract |
| Updates | Explicit MongoDB update documents | Dirty tracking, atomic mutation plans, or explicit updates |
| Identity | Caller-provided filters | Identity planner can add tenant/version/deletion constraints |
| Relations | Manual queries/aggregation | Relation definitions, eager loading, batching, diagnostics |
| Reuse | Helper functions and repositories | Scopes, specifications, macros, repositories |
| Best fit | Infrastructure, exact command control, bulk/data tooling | Application domain models and Laravel-like developer flow |

## Use the driver when

- the MongoDB command and result shape are the application contract;
- a bulk, aggregation, administrative, GridFS, or streaming workflow needs exact native options;
- hydration would add cost without adding application meaning;
- the code is implementing a lower-level repository or infrastructure service.

## Use the ORM when

- data belongs to named application models;
- assignment, casts, validation, visibility, timestamps, or soft deletion should be consistent;
- identity, tenancy, and optimistic concurrency must be applied structurally;
- relations, factories, scopes, specifications, or generated model types improve the application boundary.

## Combine them deliberately

A model can expose native collection operations where direct control is appropriate, and a repository can combine model-oriented reads with low-level aggregation or bulk execution. Keep the ownership boundary clear: one configured client/manager should serve both layers rather than creating unrelated clients in controllers.

## Failure and recovery

Both layers preserve the lower operation’s delivery information. An ORM exception after acknowledgement—such as a post-save hook failure—must remain distinguishable from a database rejection before acknowledgement. Application error translation should preserve the RawMongo cause, operation ID, phase, delivery state, and committed status.

---
id: "rawmongo-schema-migrations"
title: "Schema, Migrations & Deployment Evolution"
description: "Evolve Schema, Migrations & Deployment Evolution through compatibility-preserving, production-safe RawMongo procedures."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "schema"
group: "schema"
pageType: "migration"
layer: "schema"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/migrations"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Schema, Migrations & Deployment Evolution

RawMongo treats MongoDB database evolution as **desired state plus evidence-backed execution**. Model field schemas, MongoDB collection validators, desired-state `Schema`/`Blueprint` definitions, migration history, online phases, and durable backfills are related but distinct contracts.

## Requirements and topology

Inspection and basic collection/index changes can run on supported MongoDB deployments. Online evolution must be planned for the exact server version, topology, collection size, index behavior, replication characteristics, and application compatibility window. Fenced migration leases, deployment barriers, online migrations, and durable backfills require their RawMongo control-plane collections and indexes.

## Core contracts

```js
import {
  Schema,
  SchemaManager,
  Blueprint,
  Migrator,
  MigrationLease,
  SchemaManifest,
  DeploymentCompatibilityBarrier,
  OnlineMigrationCoordinator,
  DurableBackfillJob,
} from '#rawmongo/migrations';
```

## Three meanings of schema

| Term | Meaning |
| --- | --- |
| Model field schema | Application attributes, casts, defaults, validation, assignment, and serialization |
| Collection validator | MongoDB validation attached to a collection |
| Desired-state schema | RawMongo collection options, indexes, validators, views, and other database state expressed through `Schema`, `SchemaManager`, and `Blueprint` |

Keep these terms explicit in code reviews and migration plans.

## Safe deployment sequence

```text
inspect actual state
→ compile desired state
→ normalize and diff
→ classify risk and evidence
→ acquire fenced ownership
→ apply additive/online changes
→ backfill in bounded durable batches
→ verify data and indexes
→ activate the new application contract
→ pass the deployment compatibility barrier
→ remove old compatibility in a later contract phase
```

Destructive or contract-removing changes require explicit intent, an affected-record/collection estimate, compatible live application builds, a rollback or recovery plan, and an operator reason.

## Migration integrity

The migrator tracks files, checksums, batches, journals, duration, failures, and lock ownership. A migration lease uses heartbeats and fencing so a stale process cannot continue mutating state after another owner takes over. Checksum divergence is a release integrity failure, not an invitation to rewrite applied migration history silently.

## Online evolution

Use expand-and-contract for rolling deployments:

1. add backward-compatible schema/index support;
2. deploy code that can read old and new representations;
3. run a durable checkpointed backfill;
4. verify counts, samples, invariants, and query plans;
5. activate the new representation;
6. wait until all live builds declare compatibility;
7. remove the old representation in a later release.

Backfill batches must be bounded by records, bytes, deadline, and observed load. Workers require leases, fencing, checkpoint persistence, pause/resume, and stale-owner rejection.

## Next

Read [Schema Facade](/docs/1.x/rawmongo/schema), [Migrator Overview](/docs/1.x/rawmongo/migrator), and [OnlineMigrationCoordinator](/docs/1.x/rawmongo/schema/evolution/online-migration-coordinator) before applying production changes.

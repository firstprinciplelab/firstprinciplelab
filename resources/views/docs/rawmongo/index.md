---
id: "rawmongo-index"
title: "RawMongo"
description: "Build RawMongo through supported, topology-aware RawMongo contracts."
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
# RawMongo

RawMongo is RawNode’s complete MongoDB data platform. It combines a primitive MongoDB wire driver, an explicit operation-reliability kernel, a fluent model layer, enterprise persistence coordination, schema evolution, and Data Studio without replacing MongoDB’s own concepts.

## Choose the right entry point

| Goal | Start here |
| --- | --- |
| Connect and execute MongoDB commands directly | [Native Driver](/docs/1.x/rawmongo/driver) |
| Build models, fluent queries, relations, validation, and tenancy | [ORM](/docs/1.x/rawmongo/orm) |
| Coordinate transactions, Unit of Work, outbox, audit, and post-commit work | [Enterprise Persistence](/docs/1.x/rawmongo/enterprise) |
| Plan schemas, migrations, online evolution, and backfills | [Schema & Migrations](/docs/1.x/rawmongo/schema-migrations) |
| Inspect, analyze, preview, and operate the data architecture | [Data Studio](/docs/1.x/rawmongo/data-studio) |
| Deploy, size, secure, observe, and recover RawMongo | [Production](/docs/1.x/rawmongo/production) |

## The RawMongo stack

```text
MongoDB
   ↓
RawBSON
   ↓
Native Driver
   ↓
Operation Runtime & Reliability
   ↓
ORM & Application Data
   ↓
Enterprise Persistence & Database Lifecycle
   ↓
Data Studio
   ↓
RawNode Framework Integrations
```

Production configuration, topology, security, observability, deployment, compatibility, and graceful shutdown surround every layer.

## First result

```js
import { MongoClient } from '#rawmongo';

const client = new MongoClient(process.env.MONGO_URI, { profile: 'enterprise' });

try {
  await client.connect();
  const result = await client.db('rawnode').command({ ping: 1 });
  console.log(result);
} finally {
  await client.close({ force: true });
}
```

The client owns its topology and pools. The `finally` block is part of the correctness contract, not optional ceremony.

## Documentation contract

This release contains 829 canonical pages across 16 books. Every page declares its layer, page type, topology, capabilities, imports, source files, validation state, previous/next links, and current source revision.

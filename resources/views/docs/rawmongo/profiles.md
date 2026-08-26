---
id: "rawmongo-profiles"
title: "Profiles at a Glance"
description: "Build Profiles at a Glance through supported, topology-aware RawMongo contracts."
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
# Profiles at a Glance

RawMongo defines four compatibility/runtime profiles in the current source: `compat`, `enterprise`, `production`, and `strict`. Profiles are immutable presets merged with explicit options by `normalizeRawMongoOptions()`.

## Requirements and topology

Profiles govern RawMongo defaults and enforcement. They do not supply credentials, create indexes, elect a primary, or grant MongoDB capabilities. Validate the selected profile against the real topology, workload, document sizes, process count, latency envelope, and operational requirements.

## Profile intent

| Profile | Intent | Notable current defaults |
| --- | --- | --- |
| `compat` | Preserve permissive v1 behavior and minimal overhead | automatic topology engine, retries off, checksum verification off, segmented wire off, tracing/flight recorder off, destructive intent allowed |
| `enterprise` | Full reliability and operational visibility | SDAM, retryable reads/writes on, checksum verification, strict flags, segmented wire, tracing, flight recorder, cursor prefetch, destructive intent audited |
| `production` | Enterprise behavior with tighter operational capacities | inherits enterprise, smaller wait queue and diagnostic retention, destructive intent audited |
| `strict` | Fail earlier with tighter deadlines and resource ceilings | strict mode, 30-second operation deadline, shorter selection/connect/auth limits, smaller message/memory/cursor budgets, no cursor prefetch, destructive intent required, cardinality errors |

## Select a profile

```js
import { MongoClient } from '#rawmongo';

const client = new MongoClient(process.env.MONGO_URI, {
  profile: process.env.MONGO_PROFILE || 'production',
});
```

Or inspect a detached preset without opening a connection:

```js
import { rawMongoProfile } from '#rawmongo/config';

console.log(rawMongoProfile('strict'));
```

## Override deliberately

Explicit options can override a profile. Every override should have an owner and evidence. For example, increasing `maxPoolSize`, `maxInFlightPerConnection`, message limits, cursor budgets, or diagnostic retention can multiply memory and server pressure across every process.

```js
const client = new MongoClient(process.env.MONGO_URI, {
  profile: 'production',
  maxPoolSize: 60,
  maxConnecting: 2,
  waitQueueTimeoutMS: 8_000,
  timeoutMS: 20_000,
});
```

## Migration strategy

Move from `compat` to `enterprise` first to expose topology, checksum, tracing, flight-recording, and bounded-resource behavior. Resolve warnings and operational gaps. Then test `production` under representative load and failure injection. Adopt `strict` only after deadlines, destructive-intent capabilities, metric cardinality, cursor limits, and all required application paths are explicitly compatible.

A profile migration is complete only when source checks, offline tests, live topology tests, performance gates, memory gates, graceful shutdown, schema compatibility, and recovery procedures pass.

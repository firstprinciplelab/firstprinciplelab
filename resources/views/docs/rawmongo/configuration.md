---
id: "rawmongo-configuration"
title: "Configure the Default Connection"
description: "Build Configure the Default Connection through supported, topology-aware RawMongo contracts."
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
# Configure the Default Connection

RawMongo separates **connection identity and credentials** from **runtime policy**.

- `config/database.js` owns connection URI or host/port/database, credentials, authentication source/mechanism, replica-set identity, direct-connection mode, load-balanced mode, and named connections.
- `config/rawmongo.js` owns RawMongo lifecycle, pools, deadlines, retries, topology engine policy, limits, observability, health, cache/audit/outbox integrations, schema discovery, migrations, and command exposure.

## Requirements and topology

Configuration is evaluated before connection boot. The URI and topology-sensitive options must describe the real deployment. Setting `MONGO_REPLICA_SET`, `MONGO_LOAD_BALANCED`, retry options, or a stronger profile cannot create a capability the MongoDB deployment does not advertise.

Credentials should remain in environment-backed configuration or a secret provider. RawMongo runtime policy should not contain credential literals.

## Minimal URI configuration

```env
DB_CONNECTION=mongodb
MONGO_ENABLED=true
MONGO_URI=mongodb://127.0.0.1:27017/rawnode
MONGO_PROFILE=enterprise
MONGO_APP_NAME=RawNode
```

The current `config/database.js` resolves the URI in this order:

```text
MONGO_URI
MONGO_URL
MONGODB_URI
DATABASE_URL
DB_URI
```

When no URI is supplied, the configuration can build the connection identity from `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD`.

## Host-and-port configuration

```env
DB_CONNECTION=mongodb
DB_HOST=127.0.0.1
DB_PORT=27017
DB_NAME=rawnode
DB_USER=
DB_PASSWORD=
MONGO_AUTH_SOURCE=admin
MONGO_AUTH_MECHANISM=SCRAM-SHA-256
```

Empty credentials should be omitted, not converted into accidental literal usernames or passwords.

## Production runtime policy

```env
APP_ENV=production
MONGO_PROFILE=production
MONGO_FAIL_FAST=true
MONGO_EAGER_CONNECT=true
MONGO_READY_TIMEOUT_MS=15000
MONGO_SHUTDOWN_TIMEOUT_MS=5000
MONGO_RETRY_READS=true
MONGO_RETRY_WRITES=true
MONGO_REDACT_COMMANDS=true
```

Pool and deadline values must be sized from measured workload evidence:

```env
MONGO_MIN_POOL_SIZE=0
MONGO_MAX_POOL_SIZE=100
MONGO_MAX_CONNECTING=2
MONGO_WAIT_QUEUE_TIMEOUT_MS=10000
MONGO_MAX_IDLE_TIME_MS=60000
MONGO_SERVER_SELECTION_TIMEOUT_MS=30000
MONGO_CONNECT_TIMEOUT_MS=10000
MONGO_AUTH_TIMEOUT_MS=15000
```

Do not copy those defaults blindly into every deployment. Pool size, wait capacity, in-flight limits, memory budgets, and timeouts interact with process count, MongoDB connection limits, request concurrency, latency, and document size.

## Named connections

Named connections are additive entries beneath `database.connections`. Each can have its own URI, database, requirement policy, and eager/lazy boot behavior. Use named connections for deliberately separate workloads such as analytics, audit, or archives; do not use them as an accidental substitute for request-scoped database selection.

## Configuration verification

At boot, verify:

1. the default connection exists and uses the MongoDB driver;
2. required connection secrets are resolvable;
3. selected RawMongo profile is one of `compat`, `enterprise`, `production`, or `strict`;
4. topology options are internally compatible;
5. pool and memory limits are bounded;
6. required health/readiness policy is enabled;
7. production commands, schema discovery, and Studio mutation policy match the deployment.

Use the complete [Environment Variable Reference](/docs/1.x/rawmongo/reference/environment-variable-reference) for the source-derived key list.

---
id: "rawmongo-installation-and-runtime-requirements"
title: "Installation and Runtime Requirements"
description: "Build Installation and Runtime Requirements through supported, topology-aware RawMongo contracts."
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
# Installation and Runtime Requirements

RawMongo is consumed through the application’s canonical import map. The current framework mapping should resolve `#rawmongo` to the RawMongo root entrypoint and `#bson` to the real binary RawBSON runtime. Do not substitute the official MongoDB driver, Mongoose, or an invented package name in examples written for this source tree.

## Requirements and topology

RawMongo requires:

- a modern ESM-capable Node.js runtime;
- the current RawMongo and RawBSON source surfaces;
- a reachable MongoDB deployment;
- connection credentials, authentication source, and TLS material supplied by application configuration or a secret provider;
- a shutdown owner for every client, cursor, session, change stream, GridFS stream, Studio server, and background worker.

Basic BSON, URI, planning, model-definition, migration-planning, and memory-runtime tests can run without a live MongoDB server. Basic CRUD can run against a standalone server. Transactions, retryable writes, and resumable change-stream workflows require the topology and capability gates declared by their dedicated pages.

## Canonical imports

```js
import {
  MongoClient,
  Model,
  QueryBuilder,
  Schema,
  Migrator,
} from '#rawmongo';

import { RawMongoServiceProvider } from '#rawmongo/integrations';
```

Prefer the narrow public subpaths when an application intentionally consumes one layer:

```js
import { MongoClient, Collection } from '#rawmongo/driver';
import { Model, QueryBuilder } from '#rawmongo/orm';
import { UnitOfWork } from '#rawmongo/enterprise';
import { Schema, Migrator } from '#rawmongo/migrations';
```

The application import map remains authoritative. A documentation subpath is valid only when the current application maps it to the corresponding public RawMongo entrypoint.

## Framework boot

Register the canonical `RawMongoServiceProvider` before resolving framework-owned RawMongo connections, helpers, context services, health services, or command bindings. Production boot should resolve configuration, compile/freeze registries and manifests, establish required eager connections, and complete readiness checks before accepting dependent traffic.

No route, request, Live action, WebSocket event, or background job should discover RawMongo source files or compile documentation/data manifests in its hot path.

## Verify module resolution

```js
import { MongoClient, Model, Schema, RawMongoMetrics } from '#rawmongo';
import { RawMongoServiceProvider } from '#rawmongo/integrations';

for (const [name, value] of Object.entries({
  MongoClient,
  Model,
  Schema,
  RawMongoMetrics,
  RawMongoServiceProvider,
})) {
  if (typeof value !== 'function' && typeof value !== 'object') {
    throw new Error(`RawMongo export is unavailable: ${name}`);
  }
}
```

This verifies module resolution only. Complete installation verification also requires a live `ping`, the expected topology description, required authentication/TLS behavior, and deterministic shutdown.

## Production installation gate

Before release, validate the exact installed consumer, import map, source revisions, zero-dependency contract, public surface, configuration, schemas, migrations, examples, type declarations when present, and live topology tests. Missing artifacts in an uploaded source bundle must be reported as unavailable rather than silently reconstructed from an older release.

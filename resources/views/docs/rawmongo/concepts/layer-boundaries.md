---
id: "rawmongo-concepts-layer-boundaries"
title: "Driver, ORM, Enterprise, and Studio Boundaries"
description: "Understand Driver, ORM, Enterprise, and Studio Boundaries within Core Concepts, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "concepts"
group: "core-concepts"
pageType: "concept"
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
# Driver, ORM, Enterprise, and Studio Boundaries

Understand Driver, ORM, Enterprise, and Studio Boundaries within Core Concepts, including topology, correctness, failure, and production behavior.

> **Book:** Core Concepts  
> **Section:** Core Concepts  
> **Layer:** orientation and layer selection  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

Concept pages describe RawMongo invariants and boundaries. They are reasoning tools: use them to decide which layer owns an operation, what a result means, and how failure or cleanup must be handled.

Within that architecture, **Driver, ORM, Enterprise, and Studio Boundaries** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about driver, orm, enterprise, and studio boundaries. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { AbstractCursor, Admin, AggregationCursor, AuditTrail, AuthMechanismRegistry, Binary } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `index.js` and is included to show the current contract shape without inventing an API.

````js
'use strict';

/**
 * RawNode RawMongo
 * Zero-dependency MongoDB wire driver, fluent ORM, migrations, GridFS, and
 * enterprise runtime services. Existing v1 exports remain stable; everything
 * below the original surface is additive.
 */

import BSON from '#bson';
import * as Redis from '#redis';
import jwt from '#jwt';
import session from '#session';
import { MongoClient } from './driver/mongo_client.js';

const {
  ObjectId,
  Decimal128,
  Long,
  Timestamp,
  Double,
  Int32,
  MinKey,
  MaxKey,
  UUID,
  Binary,
} = BSON;

// ---------------------------------------------------------------------------
// Core driver
// ---------------------------------------------------------------------------
export { MongoClient } from './driver/mongo_client.js';
export { Db } from './driver/db.js';
export { Collection } from './driver/collection.js';
export { Admin } from './driver/admin.js';
export { AbstractCursor, FindCursor, AggregationCursor } from './driver/cursor.js';
export { ChangeStream } from './driver/change_stream.js';
export { ClientSession, TRANSACTION_STATES } from './driver/session.js';

// Wire, connection, URI, operation, and topology primitives.
export { WireProtocol, OP_MSG, OP_MSG_FLAGS, isIovec } from './core/protocol.js';
export { crc32c } from './core/crc32c.js';
export { ScramSHA256, ScramSHA1, MongoX509Auth, PlainAuth, AuthMechanismRegistry, defaultAuthMechanisms, createAuthMechanism, authenticateConnection, escapeScramUsername, normalizeAuthMechanism } from './core/auth.js';
export { Connection, ConnectionPool } from './core/pool.js';
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection`, `CommandDescriptor`, `CommandDescriptorRegistry`, `Connection`, `ConnectionPool`, `Db`, `Deadline`, `Decimal128`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- Public entrypoint and cleanup contracts remain explicit.
- Topology capabilities are verified rather than inferred from profile names.
- Queues, byte buffers, registries, cursors, and background work remain bounded in production profiles.

## Failure and delivery semantics

Reads, metadata operations, and local compilation can still fail because of cancellation, deadlines, selection, checkout, network, server, decode, validation, configuration, or policy errors. Preserve the RawMongo error code, phase, topology evidence, and cause when translating errors at an application boundary.

## Production considerations

- Set explicit deadlines and propagate `AbortSignal` where the public API accepts it.
- Bound pool, queue, in-flight request, message, cursor, cache, registry, and diagnostic capacities.
- Redact credentials, URIs, commands, protected fields, and tenant-sensitive values before logs or diagnostics leave the process.
- Keep discovery, manifest compilation, source scanning, and file I/O out of request hot paths.
- Close owned clients, sessions, cursors, streams, workers, Studio servers, and change streams during graceful teardown.

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |
| `rawmongo:public/core.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuthMechanismRegistry`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection` | `d9a5ec8b1659` |
| `rawmongo:public/driver.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `ChangeStream`, `ClientSession`, `Collection`, `Db`, `FindCursor` | `49c536bdfe18` |
| `rawmongo:public/orm.js` | `Factory`, `FactoryRegistry`, `FieldProtector`, `Model`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `Mongo` | `435a3dc0cf9d` |

## Related pages

- [RawMongo and RawBSON](/docs/1.x/rawmongo/concepts/rawmongo-and-rawbson)
- [Connection and Resource Ownership](/docs/1.x/rawmongo/concepts/ownership)

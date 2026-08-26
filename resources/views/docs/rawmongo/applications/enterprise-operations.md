---
id: "rawmongo-applications-enterprise-operations"
title: "Enterprise Operations Platform"
description: "Build Enterprise Operations Platform through supported, topology-aware RawMongo contracts."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "applications"
group: "applications"
pageType: "tutorial"
layer: "application"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: ["profiles", "topology", "observability", "health", "schema-manifests", "online-migrations", "durable-backfills", "deployment-barriers", "data-studio", "release-gates", "runbooks"]
imports: ["#rawmongo", "#rawmongo/migrations"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Enterprise Operations Platform

Build Enterprise Operations Platform through supported, topology-aware RawMongo contracts.

> **Book:** Complete Applications  
> **Section:** Complete Applications  
> **Layer:** complete application composition  
> **Page type:** `tutorial`  
> **Stability:** `public`

## What it is

Complete applications demonstrate composition rather than isolated methods. They show where driver, ORM, enterprise persistence, schema evolution, framework integration, tests, and operations belong in a real project.

Within that architecture, **Enterprise Operations Platform** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Follow this page in sequence and preserve the setup and cleanup shown here before moving to the next chapter.

Use this page when the application or operator needs to make a deliberate decision about enterprise operations platform. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: `profiles`, `topology`, `observability`, `health`, `schema-manifests`, `online-migrations`, `durable-backfills`, `deployment-barriers`, `data-studio`, `release-gates`, `runbooks`

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Model, AuditTrail, DomainEvent, OutboxDispatcher, OutboxLeaseLostError, UnitOfWork } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `orm/model.js` and is included to show the current contract shape without inventing an API.

````js
static watch(pipeline, options) {
        return this._collection().watch(pipeline, options);
    }

    static async bulkWrite(operations, options) {
        return this._collection().bulkWrite(operations, options);
    }

    // ==========================================
    // Stats & diagnostics
    // ==========================================

    static async stats(options) {
        return this._collection().stats(options);
    }

    static async dataSize() {
        return this._collection().dataSize();
    }

    static async storageSize() {
        return this._collection().storageSize();
    }

    static async totalIndexSize() {
        return this._collection().totalIndexSize();
    }

    static async totalSize() {
        return this._collection().totalSize();
    }

    static async isCapped() {
        return this._collection().isCapped();
    }

    static async latencyStats(options) {
        return this._collection().latencyStats(options);
    }

    // ==========================================
    // Management
    // ==========================================
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `Model`, `AuditTrail`, `DomainEvent`, `OutboxDispatcher`, `OutboxLeaseLostError`, `UnitOfWork`, `UnitOfWorkCapacityError`, `createUnitOfWork`, `currentUnitOfWork`, `Blueprint`, `Schema`, `SchemaManager`, `normalizeIndexSpec`, `PostAcknowledgementCoordinator`.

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

## Source-derived operational names

- **Errors:** `RAWMONGO_IMMUTABLE_FIELD`, `RAWMONGO_OUTBOX_HANDLER_MISSING`, `RAWMONGO_OUTBOX_LEASE_LOST`, `RAWMONGO_OUTBOX_PAYLOAD_LIMIT`, `RAWMONGO_UNIT_OF_WORK_CAPACITY`, `RAWMONGO_UNIT_OF_WORK_IDENTITY_CONFLICT`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/model.js` | `Model` | `0159a1ed5726` |
| `rawmongo:orm/unit-of-work.js` | `AuditTrail`, `DomainEvent`, `OutboxDispatcher`, `OutboxLeaseLostError`, `UnitOfWork`, `UnitOfWorkCapacityError`, `createUnitOfWork`, `currentUnitOfWork` | `d73f89c00356` |
| `rawmongo:migration/schema.js` | `Blueprint`, `Schema`, `SchemaManager`, `normalizeIndexSpec` | `27fbecf6334d` |
| `rawmongo:operations/post-ack.js` | `PostAcknowledgementCoordinator` | `9849dabc822f` |

## Related pages

- [Multi-Tenant Commerce Platform](/docs/1.x/rawmongo/applications/multi-tenant-commerce)
- [Internal Architecture](/docs/1.x/rawmongo/internals)

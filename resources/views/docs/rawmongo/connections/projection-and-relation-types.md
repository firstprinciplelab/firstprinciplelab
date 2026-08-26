---
id: "rawmongo-connections-projection-and-relation-types"
title: "Projection and Relation Types"
description: "Understand Projection and Relation Types within Connections & Types, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "orm"
group: "connections-types"
pageType: "concept"
layer: "orm"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/orm"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Projection and Relation Types

Understand Projection and Relation Types within Connections & Types, including topology, correctness, failure, and production behavior.

> **Book:** ORM & Application Data  
> **Section:** Connections & Types  
> **Layer:** model-oriented application data  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

The ORM adds Model, QueryBuilder, model definitions, identity planning, write plans, relations, validation, repositories, factories, caching, tenancy, field protection, and generated types without hiding MongoDB semantics.

Within that architecture, **Projection and Relation Types** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about projection and relation types. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { RawMongoManager, RawMongoTypeGenerator, generateRawMongoTypes, AbstractCursor, Admin, AggregationCursor } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `orm/connection-manager.js` and is included to show the current contract shape without inventing an API.

````js
const name = String(value || fallback).trim();
  if (!name || name.includes('\0')) throw new RawMongoConfigurationError('RawMongo connection name must be non-empty and contain no null bytes.');
  return name;
}

/** Named, application-scoped RawMongo connection registry. */
export class RawMongoManager extends EventEmitter {
  constructor(options = {}) {
    super();
    this.defaultConnection = nameOf(options.defaultConnection || options.default || 'default');
    this.connections = new Map();
    this.factories = new Map();
    this._connectPromises = new Map();
    this.closed = false;
    this.maxConnections = Math.max(1, Number(options.maxConnections) || 128);
    if (options.connections) {
      for (const [name, value] of Object.entries(options.connections)) {
        if (value && typeof value.connect === 'function') this.add(name, value);
        else if (typeof value === 'function') this.factory(name, value);
      }
    }
  }

  add(name, client, options = {}) {
    const key = nameOf(name);
    if (!client || typeof client.db !== 'function') throw new TypeError(`RawMongo connection [${key}] must expose db().`);
    if (!this.connections.has(key) && this.connections.size >= this.maxConnections) {
      throw new RawMongoConfigurationError(`RawMongo connection registry exceeded ${this.maxConnections} entries.`, { code: 'RAWMONGO_CONNECTION_REGISTRY_FULL' });
    }
    if (this.connections.has(key) && options.replace !== true) throw new RawMongoConfigurationError(`RawMongo connection [${key}] is already registered.`);
    this.connections.set(key, Object.freeze({ client, owned: options.owned === true, database: options.database || null, registeredAt: Date.now() }));
    this.emit('connectionRegistered', { name: key, owned: options.owned === true, database: options.database || null });
    return this;
  }

  factory(name, callback, options = {}) {
    const key = nameOf(name);
    if (typeof callback !== 'function') throw new TypeError('RawMongoManager.factory(name, callback) requires a function.');
    if (this.factories.has(key) && options.replace !== true) throw new RawMongoConfigurationError(`RawMongo connection factory [${key}] is already registered.`);
    this.factories.set(key, Object.freeze({ callback, owned: options.owned !== false, database: options.database || null }));
    return this;
  }

  has(name = this.defaultConnection) { return this.connections.has(nameOf(name)) || this.factories.has(nameOf(name)); }
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `RawMongoManager`, `RawMongoTypeGenerator`, `generateRawMongoTypes`, `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection`, `CommandDescriptor`, `CommandDescriptorRegistry`, `Connection`, `ConnectionPool`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- Security scopes, tenant identity, optimistic version, discriminator, and deletion state are composed separately from ordinary user predicates where required.
- Persistence plans should use targeted atomic operators and detect conflicting paths before delivery.

## Failure and delivery semantics

Reads, metadata operations, and local compilation can still fail because of cancellation, deadlines, selection, checkout, network, server, decode, validation, configuration, or policy errors. Preserve the RawMongo error code, phase, topology evidence, and cause when translating errors at an application boundary.

## Production considerations

- Set explicit deadlines and propagate `AbortSignal` where the public API accepts it.
- Bound pool, queue, in-flight request, message, cursor, cache, registry, and diagnostic capacities.
- Redact credentials, URIs, commands, protected fields, and tenant-sensitive values before logs or diagnostics leave the process.
- Keep discovery, manifest compilation, source scanning, and file I/O out of request hot paths.
- Close owned clients, sessions, cursors, streams, workers, Studio servers, and change streams during graceful teardown.

## Source-derived operational names

- **Errors:** `RAWMONGO_CONNECTION_NOT_READY`, `RAWMONGO_CONNECTION_REGISTRY_FULL`, `RAWMONGO_CONNECTION_UNDEFINED`
- **Events:** `closed`, `connectionCloseFailed`, `connectionReady`, `connectionRegistered`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/connection-manager.js` | `RawMongoManager` | `ed452f69fcbf` |
| `rawmongo:orm/type-generator.js` | `RawMongoTypeGenerator`, `generateRawMongoTypes` | `67890fe96f45` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |
| `rawmongo:tsconfig.types.json` | No public symbol inferred; see source excerpt. | `e1cc9432ae3f` |

## Related pages

- [Generated Model Attributes](/docs/1.x/rawmongo/connections/generated-model-attributes)
- [Schema, Migrations & Deployment Evolution](/docs/1.x/rawmongo/schema-migrations)

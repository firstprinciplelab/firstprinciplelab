---
id: "rawmongo-connections-generated-model-attributes"
title: "Generated Model Attributes"
description: "Understand Generated Model Attributes within Connections & Types, including topology, correctness, failure, and production behavior."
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
# Generated Model Attributes

Understand Generated Model Attributes within Connections & Types, including topology, correctness, failure, and production behavior.

> **Book:** ORM & Application Data  
> **Section:** Connections & Types  
> **Layer:** model-oriented application data  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

The ORM adds Model, QueryBuilder, model definitions, identity planning, write plans, relations, validation, repositories, factories, caching, tenancy, field protection, and generated types without hiding MongoDB semantics.

Within that architecture, **Generated Model Attributes** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about generated model attributes. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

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
model(ModelClass, options = {}) {
    if (typeof ModelClass !== 'function') throw new TypeError('RawMongoManager.model(ModelClass) requires a model class.');
    const name = nameOf(options.connection || this.currentName());
    const client = this.client(name);
    const database = options.database || this.connections.get(name)?.database || ModelClass.database || null;
    const Scoped = ModelClass.onConnection ? ModelClass.onConnection(name, { manager: this }) : class extends ModelClass {};
    Scoped.setClient(client);
    if (database) Scoped.setDatabase(database);
    return Scoped;
  }

  run(name, callback, options = {}) {
    if (typeof callback !== 'function') throw new TypeError('RawMongoManager.run(name, callback) requires a callback.');
    const connectionName = nameOf(name || this.defaultConnection);
    return runMongoContext({ ...(getMongoContext() || {}), ...options, connectionName }, () => callback(this.client(connectionName), this));
  }

  setDefault(name) { this.defaultConnection = nameOf(name); return this; }

  snapshot() {
    return Object.freeze({
      defaultConnection: this.defaultConnection,
      maxConnections: this.maxConnections,
      closed: this.closed,
      connections: Object.freeze(Array.from(this.connections, ([name, record]) => Object.freeze({
        name,
        owned: record.owned,
        database: record.database,
        connected: record.client?.connected === true || record.client?.s?.connected === true,
        registeredAt: record.registeredAt,
      }))),
      factories: Object.freeze(Array.from(this.factories.keys())),
      connecting: Object.freeze(Array.from(this._connectPromises.keys())),
    });
  }

  async close(options = {}) {
    if (this.closed) return this.snapshot();
    this.closed = true;
    await Promise.allSettled(Array.from(this._connectPromises.values()));
    const tasks = [];
    for (const [name, record] of this.connections) {
      if (record.owned || options.closeExternal === true) tasks.push(Promise.resolve(record.client.close?.(options)).catch((error) => this.emit('connectionCloseFailed', { name, error })));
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
| `rawmongo:public/orm.js` | `Factory`, `FactoryRegistry`, `FieldProtector`, `Model`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `Mongo` | `435a3dc0cf9d` |

## Related pages

- [Type Generator](/docs/1.x/rawmongo/connections/type-generator)
- [Projection and Relation Types](/docs/1.x/rawmongo/connections/projection-and-relation-types)

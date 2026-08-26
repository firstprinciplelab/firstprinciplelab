---
id: "rawmongo-builder-chunking-and-streaming"
title: "Chunking and Streaming"
description: "Chunking and Streaming module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "orm"
group: "builder"
pageType: "module"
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
# Chunking and Streaming

Chunking and Streaming module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** ORM & Application Data  
> **Section:** QueryBuilder  
> **Layer:** model-oriented application data  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The ORM adds Model, QueryBuilder, model definitions, identity planning, write plans, relations, validation, repositories, factories, caching, tenancy, field protection, and generated types without hiding MongoDB semantics.

Within that architecture, **Chunking and Streaming** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about chunking and streaming. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { QueryBuilder, QueryAst, QuerySpecification, defineSpecification, Factory, FactoryRegistry } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `orm/builder.js` and is included to show the current contract shape without inventing an API.

````js
async decrement(column, amount = 1) {
    return this.increment(column, -amount);
  }

  // ==========================================
  // Advanced Retrieval (Pagination & Chunking)
  // ==========================================

  async paginate(perPage = 15, page = 1) {
    const skip = (page - 1) * perPage;

    // Aggregation pagination (accurate totals)
    if (this._isAggregation) {
      const options = this._options;

      // Base pipeline WITHOUT pagination stages
      const base = [{ $match: this._effectiveFilter() }, ...this._pipeline];
      if (options.sort) base.push({ $sort: options.sort });

      // Count AFTER base pipeline
      const countPipe = base.concat([{ $count: "count" }]);
      const countArr = await this.collection.aggregate(countPipe, options).toArray();
      const total = (countArr[0] && countArr[0].count) || 0;

      // Page data
      const pagePipe = base.slice();
      pagePipe.push({ $skip: skip }, { $limit: perPage });
      if (options.projection) pagePipe.push({ $project: options.projection });

      let rows = await this.collection.aggregate(pagePipe, options).toArray();

      let data = rows;

      if (!this._lean && this.modelClass) {
        const MC = this.modelClass;
        if (typeof MC._hydrateMany === "function") data = MC._hydrateMany(rows);
        else data = rows.map((d) => new MC(d, { exists: true }));
      }

      if (this._populates && this._populates.length && data && data.length) {
        await this._applyPopulate(data);
      }
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `QueryBuilder`, `QueryAst`, `QuerySpecification`, `defineSpecification`, `Factory`, `FactoryRegistry`, `FieldProtector`, `Model`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `Mongo`, `MongoRepository`, `QueryCacheCoordinator`, `RawMongoManager`, `RawMongoTypeGenerator`, `RawNodeValidatorAdapter`, `RelationBatchRegistry`.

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

- **Errors:** `RAWMONGO_COLLECTION_BYTE_LIMIT`, `RAWMONGO_COLLECTION_DOCUMENT_LIMIT`, `RAWMONGO_SOLE_MULTIPLE`, `RAWMONGO_SOLE_NOT_FOUND`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/builder.js` | `QueryBuilder` | `7ddd00749d8a` |
| `rawmongo:orm/query-ast.js` | `QueryAst`, `QuerySpecification`, `defineSpecification` | `b2e6aa90d1d3` |
| `rawmongo:public/orm.js` | `Factory`, `FactoryRegistry`, `FieldProtector`, `Model`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `Mongo` | `435a3dc0cf9d` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |

## Related pages

- [Cursor Pagination](/docs/1.x/rawmongo/builder/cursor-pagination)
- [Aggregation from the Builder](/docs/1.x/rawmongo/builder/aggregation-from-the-builder)

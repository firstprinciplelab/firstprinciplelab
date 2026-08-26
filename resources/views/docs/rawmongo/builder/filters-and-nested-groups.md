---
id: "rawmongo-builder-filters-and-nested-groups"
title: "Filters and Nested Groups"
description: "Filters and Nested Groups module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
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
# Filters and Nested Groups

Filters and Nested Groups module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** ORM & Application Data  
> **Section:** QueryBuilder  
> **Layer:** model-oriented application data  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The ORM adds Model, QueryBuilder, model definitions, identity planning, write plans, relations, validation, repositories, factories, caching, tenancy, field protection, and generated types without hiding MongoDB semantics.

Within that architecture, **Filters and Nested Groups** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about filters and nested groups. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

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
whereNot(callback) {
    if (typeof callback !== "function") throw new TypeError("whereNot(callback) requires a function.");
    const nested = this._nestedBuilder();
    callback(nested);
    if (Object.keys(nested._filter).length) {
      if (!Array.isArray(this._filter.$nor)) this._filter.$nor = [];
      this._filter.$nor.push(nested._filter);
    }
    return this;
  }

  whereAny(columns, operator, value) {
    const fields = Array.isArray(columns) ? columns : [columns];
    const clauses = fields.map((column) => { const condition = {}; this._whereInto(condition, column, operator, value, 3); return condition; });
    if (!Array.isArray(this._filter.$and)) this._filter.$and = [];
    this._filter.$and.push({ $or: clauses });
    return this;
  }

  whereAll(columns, operator, value) {
    const fields = Array.isArray(columns) ? columns : [columns];
    for (const column of fields) this.where(column, operator, value);
    return this;
  }

  whereNone(columns, operator, value) {
    const fields = Array.isArray(columns) ? columns : [columns];
    const clauses = fields.map((column) => { const condition = {}; this._whereInto(condition, column, operator, value, 3); return condition; });
    if (!Array.isArray(this._filter.$nor)) this._filter.$nor = [];
    this._filter.$nor.push(...clauses);
    return this;
  }

  whereIn(column, values) {
    if (!Array.isArray(values)) values = [values];

    if (column === "_id") {
      // Only allocate if we actually need to cast something.
      let needsCast = false;
      for (let i = 0; i < values.length; i++) {
        const v = values[i];
        if (typeof v === "string" && v.length === 24 && ObjectId.isValid(v)) {
          needsCast = true;
          break;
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

- **Errors:** `RAWMONGO_COLLECTION_BYTE_LIMIT`, `RAWMONGO_COLLECTION_DOCUMENT_LIMIT`, `RAWMONGO_DEADLINE_EXCEEDED`, `RAWMONGO_RETRY_BUDGET_EXHAUSTED`, `RAWMONGO_SOLE_MULTIPLE`, `RAWMONGO_SOLE_NOT_FOUND`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/builder.js` | `QueryBuilder` | `7ddd00749d8a` |
| `rawmongo:orm/query-ast.js` | `QueryAst`, `QuerySpecification`, `defineSpecification` | `b2e6aa90d1d3` |
| `rawmongo:public/orm.js` | `Factory`, `FactoryRegistry`, `FieldProtector`, `Model`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `Mongo` | `435a3dc0cf9d` |
| `rawmongo:retry.js` | `RetryBudget`, `isRetryableMongoError`, `shouldRetryCommand`, `sleep` | `cd314786a98a` |

## Related pages

- [Builder Immutability and Cloning](/docs/1.x/rawmongo/builder/builder-immutability-and-cloning)
- [Projection and Sorting](/docs/1.x/rawmongo/builder/projection-and-sorting)

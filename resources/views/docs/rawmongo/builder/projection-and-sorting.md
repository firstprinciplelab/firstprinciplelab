---
id: "rawmongo-builder-projection-and-sorting"
title: "Projection and Sorting"
description: "Projection and Sorting module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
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
imports: ["#rawmongo", "#rawmongo/studio"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Projection and Sorting

Projection and Sorting module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** ORM & Application Data  
> **Section:** QueryBuilder  
> **Layer:** model-oriented application data  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The ORM adds Model, QueryBuilder, model definitions, identity planning, write plans, relations, validation, repositories, factories, caching, tenancy, field protection, and generated types without hiding MongoDB semantics.

Within that architecture, **Projection and Sorting** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about projection and sorting. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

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
async findOneAndDelete(arg1, arg2) {
    let result;

    if (arg2 !== undefined) {
      result = await this.collection.findOneAndDelete(arg1, arg2);
    } else if (arg1 && (arg1.sort || arg1.projection || arg1.maxTimeMS)) {
      result = await this.collection.findOneAndDelete(this._effectiveFilter(), arg1);
    } else if (Object.keys(this._effectiveFilter()).length > 0) {
      result = await this.collection.findOneAndDelete(this._effectiveFilter(), arg1 || {});
    } else {
      result = await this.collection.findOneAndDelete(arg1 || {}, {});
    }

    if (result && this.modelClass && !this._lean) {
      return new this.modelClass(result, { exists: true });
    }
    return result;
  }

  // ==========================================
  // Populate internals
  // ==========================================

  async _applyPopulate(docs) {
    const populates = this._populates;
    if (!populates || populates.length === 0) return;

    for (let i = 0; i < populates.length; i++) {
      await this._populateOne(docs, populates[i]);
    }
  }

  _normalizePopulateConfig(cfg) {
    const out = { ...cfg };

    const path = out.path;
    if (!path) return null;

    const MC = this.modelClass;

    // Prefer an explicitly declared relationship. This remains additive to
    // schema-ref inference and legacy populate configuration.
    if (MC) {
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
| `rawmongo:studio/generation/DataTemplates.js` | `backfillTemplate`, `castTemplate`, `definitionTemplate`, `eventTemplate`, `factoryTemplate`, `migrationTemplate`, `modelTemplate`, `observerTemplate` | `eaabf794b504` |

## Related pages

- [Filters and Nested Groups](/docs/1.x/rawmongo/builder/filters-and-nested-groups)
- [Pagination](/docs/1.x/rawmongo/builder/pagination)

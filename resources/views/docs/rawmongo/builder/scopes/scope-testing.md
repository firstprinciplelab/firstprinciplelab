---
id: "rawmongo-builder-scopes-scope-testing"
title: "Scope Testing"
description: "Understand Scope Testing within Scopes & Macros, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "orm"
group: "scopes-macros"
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
# Scope Testing

Understand Scope Testing within Scopes & Macros, including topology, correctness, failure, and production behavior.

> **Book:** ORM & Application Data  
> **Section:** Scopes & Macros  
> **Layer:** model-oriented application data  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

The ORM adds Model, QueryBuilder, model definitions, identity planning, write plans, relations, validation, repositories, factories, caching, tenancy, field protection, and generated types without hiding MongoDB semantics.

Within that architecture, **Scope Testing** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about scope testing. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { QueryBuilder, ExtensionRegistry, RAWMONGO_EXTENSION_LIMITS, RawMongoExtensions, createRawMongoExtensions, TENANT_BYPASS_CAPABILITY } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `orm/builder.js` and is included to show the current contract shape without inventing an API.

````js
if (seen.has(key)) continue;
      seen.add(key);
      uniq.push(id);
    }

    // Fetch related docs. Concurrent relation loads with the same query shape
    // are coalesced through the request-scoped batch registry.
    const fetchRelated = async (keys) => {
      const qb = RelatedModel.query();
      if (this._lean) qb.lean(true);
      if (config.match) qb.where(config.match);
      if (config.select) qb.select(config.select);
      if (config.sort) qb.orderBy(config.sort);
      if (config.populate) qb.populate(config.populate);
      qb.whereIn(foreignField, keys);
      return qb.get();
    };
    const context = getMongoContext() || {};
    const shape = {
      ownerModel: this.modelClass?.name || null,
      relatedModel: RelatedModel.name,
      database: RelatedModel.database || this.collection?.dbName || this.collection?.db?.databaseName || null,
      collection: RelatedModel.collection || RelatedModel.collectionName || null,
      foreignField,
      match: config.match || null,
      select: config.select || null,
      sort: config.sort || null,
      populate: config.populate || null,
      lean: this._lean,
      tenantId: context.tenantId ?? null,
    };
    const registry = getRelationBatchRegistry({
      onNPlusOne: (diagnostic) => {
        const payload = { ...diagnostic, relation: as, ownerModel: this.modelClass?.name || null, relatedModel: RelatedModel.name };
        try { this.collection?.client?.emit?.('relationNPlusOne', payload); } catch {}
        try { this.collection?.client?.flightRecorder?.record?.('relationNPlusOne', payload); } catch {}
      },
    });
    const relatedDocs = registry
      ? await registry.load({
          signature: relationBatchSignature(shape),
          shape,
          keys: uniq,
          loader: fetchRelated,
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `QueryBuilder`, `ExtensionRegistry`, `RAWMONGO_EXTENSION_LIMITS`, `RawMongoExtensions`, `createRawMongoExtensions`, `TENANT_BYPASS_CAPABILITY`, `TenantContext`, `TenantManager`, `assertTenantDocument`, `getTenantId`, `runTenantContext`, `FakeClock`, `MemoryCollection`, `MemoryCursor`, `MemoryDb`, `MemoryMongoClient`, `ScriptedConnection`, `applyUpdate`.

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
- **Events:** `close`, `open`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/builder.js` | `QueryBuilder` | `7ddd00749d8a` |
| `rawmongo:extensions/registry.js` | `ExtensionRegistry`, `RAWMONGO_EXTENSION_LIMITS`, `RawMongoExtensions`, `createRawMongoExtensions` | `9c8927d0c701` |
| `rawmongo:orm/tenancy.js` | `TENANT_BYPASS_CAPABILITY`, `TenantContext`, `TenantManager`, `assertTenantDocument`, `getTenantId`, `runTenantContext` | `2551041596d4` |
| `rawmongo:testing/index.js` | `FakeClock`, `MemoryCollection`, `MemoryCursor`, `MemoryDb`, `MemoryMongoClient`, `ScriptedConnection`, `applyUpdate`, `matchesFilter` | `39918a6f58ec` |

## Related pages

- [Extension Freezing](/docs/1.x/rawmongo/builder/scopes/extension-freezing)
- [WritePlan Overview](/docs/1.x/rawmongo/model/write-plans/write-plan-overview)

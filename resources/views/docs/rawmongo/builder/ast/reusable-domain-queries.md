---
id: "rawmongo-builder-ast-reusable-domain-queries"
title: "Reusable Domain Queries"
description: "Understand Reusable Domain Queries within Query AST & Specifications, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "orm"
group: "query-ast"
pageType: "concept"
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
# Reusable Domain Queries

Understand Reusable Domain Queries within Query AST & Specifications, including topology, correctness, failure, and production behavior.

> **Book:** ORM & Application Data  
> **Section:** Query AST & Specifications  
> **Layer:** model-oriented application data  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

The ORM adds Model, QueryBuilder, model definitions, identity planning, write plans, relations, validation, repositories, factories, caching, tenancy, field protection, and generated types without hiding MongoDB semantics.

Within that architecture, **Reusable Domain Queries** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about reusable domain queries. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { QueryAst, QuerySpecification, defineSpecification, QueryBuilder, AbstractCursor, Admin } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `orm/query-ast.js` and is included to show the current contract shape without inventing an API.

````js
cache: { ttl: builder._cacheTTL || 0, tags: builder._cacheTags?.() || [] },
      metadata: options.metadata || {},
    });
  }
}

/** Reusable, composable domain query contract. */
export class QuerySpecification {
  constructor(options = {}) {
    this.name = String(options.name || 'anonymous');
    this.predicate = freeze(deepClone(options.predicate || options.filter || {}));
    this.projection = options.projection ? freeze(deepClone(options.projection)) : null;
    this.sort = options.sort ? freeze(deepClone(options.sort)) : null;
    this.limit = options.limit == null ? null : Math.max(0, Number(options.limit) || 0);
    this.policy = freeze(deepClone(options.policy || options.budget || {}));
    this.cache = freeze(deepClone(options.cache || {}));
    this.relations = freeze(deepClone(options.relations || []));
    this.metadata = freeze(deepClone(options.metadata || {}));
    this.fingerprint = canonicalHash(this.toJSON({ fingerprint: false }));
    Object.freeze(this);
  }

  apply(builder) {
    if (!builder || typeof builder.where !== 'function') throw new TypeError('QuerySpecification.apply(builder) requires a QueryBuilder.');
    if (Object.keys(this.predicate).length) builder.where(deepClone(this.predicate));
    if (this.projection) builder.project(deepClone(this.projection));
    if (this.sort) builder.orderBy(deepClone(this.sort));
    if (this.limit != null) builder.limit(this.limit);
    if (Object.keys(this.policy).length) builder.budget(this.policy);
    if (this.cache.ttl && typeof builder.cache === 'function') builder.cache(this.cache.ttl);
    if (this.relations.length) builder.populate(deepClone(this.relations));
    return builder;
  }

  and(other) {
    const rhs = other instanceof QuerySpecification ? other : new QuerySpecification(other);
    return new QuerySpecification({
      name: `${this.name}&${rhs.name}`,
      predicate: { $and: [this.predicate, rhs.predicate] },
      policy: { ...this.policy, ...rhs.policy },
      metadata: { ...this.metadata, ...rhs.metadata },
    });
  }
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `QueryAst`, `QuerySpecification`, `defineSpecification`, `QueryBuilder`, `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection`, `CommandDescriptor`, `CommandDescriptorRegistry`, `Connection`.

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
| `rawmongo:orm/query-ast.js` | `QueryAst`, `QuerySpecification`, `defineSpecification` | `b2e6aa90d1d3` |
| `rawmongo:orm/builder.js` | `QueryBuilder` | `7ddd00749d8a` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |
| `rawmongo:studio/queries/SlowQueryInspector.js` | `SlowQueryInspector` | `2cdfb576dc0b` |

## Related pages

- [Specification Composition](/docs/1.x/rawmongo/builder/ast/specification-composition)
- [Policy and Index Metadata](/docs/1.x/rawmongo/builder/ast/policy-and-index-metadata)

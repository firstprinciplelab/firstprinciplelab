---
id: "rawmongo-relations-relation-counts-and-existence"
title: "Relation Counts and Existence"
description: "Understand Relation Counts and Existence within Relations, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "orm"
group: "relations"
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
# Relation Counts and Existence

Understand Relation Counts and Existence within Relations, including topology, correctness, failure, and production behavior.

> **Book:** ORM & Application Data  
> **Section:** Relations  
> **Layer:** model-oriented application data  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

The ORM adds Model, QueryBuilder, model definitions, identity planning, write plans, relations, validation, repositories, factories, caching, tenancy, field protection, and generated types without hiding MongoDB semantics.

Within that architecture, **Relation Counts and Existence** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about relation counts and existence. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Relation, RelationDefinition, assignRelation, createRelation, defineRelation, getRelationDefinition } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer C — ORM

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/063-relation-counts-and-existence/index.js`.

```js
'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';
import { Model } from '#rawmongo';

class CookbookUser extends Model {
  static collectionName = 'cookbook_users';
  static schema = Object.freeze({
    name: Object.freeze({ type: String, required: true }),
    email: Object.freeze({ type: String, required: true, lowercase: true }),
    active: Object.freeze({ type: Boolean, default: true }),
    visits: Object.freeze({ type: Number, default: 0 }),
    tags: Object.freeze({ type: [String], default: () => [] }),
    tenant_id: Object.freeze({ type: String, required: false }),
  });
  static fillable = Object.freeze(['name', 'email', 'active', 'visits', 'tags', 'tenant_id']);
  static hidden = Object.freeze(['internal_note']);
}

    export async function main() {
      return withMemory(async (client) => {
        CookbookUser.setClient(client);
        CookbookUser.setDatabase('rawmongo_cookbook');
        await CookbookUser.create({ name: 'Ada', email: 'ada@example.test', active: true });
    await CookbookUser.create({ name: 'Grace', email: 'grace@example.test', active: false });
    const query = CookbookUser.query().withCount('posts').withExists('profile');
    const ast = query.toAst().toJSON();
    assert.equal(Array.isArray(ast.relationAggregates), true);
    print('relation-counts-and-existence', ast.relationAggregates);
      });
    }

    if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `Relation`, `RelationDefinition`, `assignRelation`, `createRelation`, `defineRelation`, `getRelationDefinition`, `normalizeDefinition`, `relationDefinitions`, `relations`, `RelationBatchRegistry`, `getRelationBatchRegistry`, `relationBatchSignature`, `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`.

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

- **Errors:** `RAWMONGO_RELATION_BATCH_BYTE_LIMIT`, `RAWMONGO_RELATION_BATCH_GROUP_LIMIT`, `RAWMONGO_RELATION_BATCH_KEY_LIMIT`, `RAWMONGO_RELATION_N_PLUS_ONE`

## Testing

```bash
node --check resources/docs/rawmongo/examples/063-relation-counts-and-existence/index.js
node resources/docs/rawmongo/examples/063-relation-counts-and-existence/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/relations.js` | `Relation`, `RelationDefinition`, `assignRelation`, `createRelation`, `defineRelation`, `getRelationDefinition`, `normalizeDefinition`, `relationDefinitions` | `90b3dcebf7f3` |
| `rawmongo:orm/relation-batch.js` | `RelationBatchRegistry`, `getRelationBatchRegistry`, `relationBatchSignature` | `afe27404dafe` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |
| `rawmongo:studio/validation/RelationValidator.js` | `RelationValidator` | `d8c67a4c6a89` |

## Related pages

- [`loadMissing`](/docs/1.x/rawmongo/relations/load-missing)
- [Request-Scoped Relation Batching](/docs/1.x/rawmongo/relations/request-scoped-relation-batching)

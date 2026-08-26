---
id: "rawmongo-relations-relation-definitions"
title: "Relation Definitions"
description: "Understand Relation Definitions within Relations, including topology, correctness, failure, and production behavior."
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
# Relation Definitions

Understand Relation Definitions within Relations, including topology, correctness, failure, and production behavior.

> **Book:** ORM & Application Data  
> **Section:** Relations  
> **Layer:** model-oriented application data  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

The ORM adds Model, QueryBuilder, model definitions, identity planning, write plans, relations, validation, repositories, factories, caching, tenancy, field protection, and generated types without hiding MongoDB semantics.

Within that architecture, **Relation Definitions** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about relation definitions. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Relation, RelationDefinition, assignRelation, createRelation, defineRelation, getRelationDefinition } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `orm/relations.js` and is included to show the current contract shape without inventing an API.

````js
relationDefinitions(ModelClass).set(String(name), definitionOrResolver);
  return ModelClass;
}

export function getRelationDefinition(modelOrClass, name) {
  const ModelClass = typeof modelOrClass === 'function' ? modelOrClass : modelOrClass?.constructor;
  const raw = relationDefinitions(ModelClass).get(String(name));
  if (!raw) return null;
  if (raw instanceof RelationDefinition) return raw;
  if (typeof raw === 'function') {
    const result = raw.call(typeof modelOrClass === 'function' ? null : modelOrClass, modelOrClass);
    return normalizeDefinition(result);
  }
  return normalizeDefinition(raw);
}

export function createRelation(parent, name) {
  const definition = getRelationDefinition(parent, name);
  if (!definition) throw new RawMongoConfigurationError(`Relation '${name}' is not defined on ${parent?.constructor?.name || 'Model'}.`);
  return new Relation(parent, definition, name);
}

export function normalizeDefinition(value) {
  if (value instanceof RelationDefinition) return value;
  if (!value || typeof value !== 'object') throw new RawMongoConfigurationError('Invalid relation definition.');
  return new RelationDefinition(value.type, value.model || value.RelatedModel, value);
}

export const relations = Object.freeze({
  belongsTo(RelatedModel, options = {}) {
    return new RelationDefinition('belongsTo', RelatedModel, {
      localField: options.foreignKey || options.localField || `${String(typeof RelatedModel === 'function' ? RelatedModel.name : RelatedModel).replace(/Model$/, '').toLowerCase()}_id`,
      foreignField: options.ownerKey || options.foreignField || '_id',
      ...options,
      justOne: true,
    });
  },
  hasOne(RelatedModel, options = {}) {
    return new RelationDefinition('hasOne', RelatedModel, {
      localField: options.localKey || options.localField || '_id',
      foreignField: options.foreignKey || options.foreignField || inferForeignKey(options.parentModel || { name: 'model' }),
      ...options,
      justOne: true,
    });
````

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

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/relations.js` | `Relation`, `RelationDefinition`, `assignRelation`, `createRelation`, `defineRelation`, `getRelationDefinition`, `normalizeDefinition`, `relationDefinitions` | `90b3dcebf7f3` |
| `rawmongo:orm/relation-batch.js` | `RelationBatchRegistry`, `getRelationBatchRegistry`, `relationBatchSignature` | `afe27404dafe` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |
| `rawmongo:studio/validation/RelationValidator.js` | `RelationValidator` | `d8c67a4c6a89` |

## Related pages

- [Polymorphic Relations](/docs/1.x/rawmongo/relations/polymorphic-relations)
- [Eager Loading](/docs/1.x/rawmongo/relations/eager-loading)

---
id: "rawmongo-model-casts-key-ids-and-rotation"
title: "Key IDs and Rotation"
description: "Understand Key IDs and Rotation within Casts & Field Protection, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "orm"
group: "casts-protection"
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
# Key IDs and Rotation

Understand Key IDs and Rotation within Casts & Field Protection, including topology, correctness, failure, and production behavior.

> **Book:** ORM & Application Data  
> **Section:** Casts & Field Protection  
> **Layer:** model-oriented application data  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

The ORM adds Model, QueryBuilder, model definitions, identity planning, write plans, relations, validation, repositories, factories, caching, tenancy, field protection, and generated types without hiding MongoDB semantics.

Within that architecture, **Key IDs and Rotation** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about key ids and rotation. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Model, FieldProtector, AbstractCursor, Admin, AggregationCursor, AuditTrail } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `orm/model.js` and is included to show the current contract shape without inventing an API.

````js
if (!foreignKey) foreignKey = RelatedModel.name.toLowerCase() + "_ids";
        const ids = this._doc[foreignKey] || EMPTY_ARRAY;
        return RelatedModel.query().whereIn(relatedKey, ids);
    }

    belongsToManyInverse(RelatedModel, foreignKey = null) {
        if (!foreignKey) foreignKey = this.constructor.name.toLowerCase() + "_ids";
        // Query: { role_ids: this._id } matches arrays containing the value
        return RelatedModel.query().where(foreignKey, this._doc._id);
    }

    hasManyThrough(RelatedModel, IntermediateModel, firstKey = null, secondKey = null) {
        if (!firstKey) firstKey = this.constructor.name.toLowerCase() + "_id";
        if (!secondKey) secondKey = IntermediateModel.name.toLowerCase() + "_id";

        const builder = RelatedModel.query();
        builder._isAggregation = true;
        builder._pipeline.push(
            {
                $lookup: {
                    from: IntermediateModel.collectionName,
                    localField: secondKey,
                    foreignField: "_id",
                    as: "__intermediate_doc",
                },
            },
            { $match: { [`__intermediate_doc.${firstKey}`]: this._doc._id } },
            { $project: { __intermediate_doc: 0 } }
        );

        return builder;
    }

    morphMany(RelatedModel, name) {
        const type = this.constructor.name;
        const id = this._doc._id;

        return RelatedModel.query().where(`${name}_id`, id).where(`${name}_type`, type);
    }

    async morphTo(name) {
        const id = this._doc[`${name}_id`];
        const type = this._doc[`${name}_type`];
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `Model`, `FieldProtector`, `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection`, `CommandDescriptor`, `CommandDescriptorRegistry`, `Connection`, `ConnectionPool`, `Db`.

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

- **Errors:** `RAWMONGO_DETERMINISTIC_ENCRYPTION_UNSAFE`, `RAWMONGO_FIELD_ENVELOPE_UNSUPPORTED`, `RAWMONGO_FIELD_KEY_ID_REQUIRED`, `RAWMONGO_FIELD_KEY_MISSING`, `RAWMONGO_FIELD_KEY_WEAK`, `RAWMONGO_IMMUTABLE_FIELD`, `RAWMONGO_PROTECTED_FIELD_OPERATOR_DENIED`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/model.js` | `Model` | `0159a1ed5726` |
| `rawmongo:orm/field-protection.js` | `FieldProtector` | `87c08333125c` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |
| `rawmongo:public/orm.js` | `Factory`, `FactoryRegistry`, `FieldProtector`, `Model`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `Mongo` | `435a3dc0cf9d` |

## Related pages

- [Deterministic Protection and Blind Indexes](/docs/1.x/rawmongo/model/casts/deterministic-protection-and-blind-indexes)
- [Tenant-Separated Protection](/docs/1.x/rawmongo/model/casts/tenant-separated-protection)

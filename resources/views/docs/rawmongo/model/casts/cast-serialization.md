---
id: "rawmongo-model-casts-cast-serialization"
title: "Cast Serialization"
description: "Understand Cast Serialization within Casts & Field Protection, including topology, correctness, failure, and production behavior."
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
# Cast Serialization

Understand Cast Serialization within Casts & Field Protection, including topology, correctness, failure, and production behavior.

> **Book:** ORM & Application Data  
> **Section:** Casts & Field Protection  
> **Layer:** model-oriented application data  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

The ORM adds Model, QueryBuilder, model definitions, identity planning, write plans, relations, validation, repositories, factories, caching, tenancy, field protection, and generated types without hiding MongoDB semantics.

Within that architecture, **Cast Serialization** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about cast serialization. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Model, FieldProtector, Factory, FactoryRegistry, ModelDefinition, ModelFactory } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `orm/model.js` and is included to show the current contract shape without inventing an API.

````js
if (result && typeof result === "object") this._doc = result.value || result.data || result;
            } else this.validate(options);
        } else if (schema) {
            this._doc = await Validator.validateAsync(this._doc, schema, {
                ...options, profile: options.profile || ctor._client?.options?.profile || "compat", mutate: true,
                strict: options.strict !== undefined ? !!options.strict : !!ctor.strict,
                cast: options.cast !== false,
            });
        }
        this._id = this._doc?._id ?? this._id;
        await ctor._runHooks("post", "validate", this);
        return true;
    }

    _identityPlanner(options = {}) {
        return new ModelIdentityPlanner(this, options);
    }

    _buildIdentityFilter(options = {}) {
        return this._identityPlanner(options).build(options);
    }

    _assertPersistenceResult(result, plan, options = {}) {
        return this._identityPlanner(options).assertResult(result, plan, options);
    }

    async _runCommittedHook(operation, payload = this) {
        try {
            await this.constructor._runHooks("post", operation, this);
        } catch (error) {
            throw new RawMongoPostCommitError(
                `${this.constructor.name}.${operation} committed, but a post-${operation} hook failed: ${error?.message || error}`,
                {
                    cause: error,
                    result: payload,
                    commandName: operation,
                    dbName: this.constructor._resolveDbName(),
                    collectionName: this.constructor.collectionName,
                    tenantId: getMongoContext()?.tenantId ?? null,
                    details: { model: this.constructor.name, id: this._doc?._id ?? null, hook: `post:${operation}` },
                },
            );
        }
    }
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `Model`, `FieldProtector`, `Factory`, `FactoryRegistry`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `Mongo`, `MongoRepository`, `QueryAst`, `QueryBuilder`, `QueryCacheCoordinator`, `QuerySpecification`, `RawMongoManager`, `RawMongoTypeGenerator`, `RawNodeValidatorAdapter`, `RelationBatchRegistry`, `TenantMongoRepository`.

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
| `rawmongo:public/orm.js` | `Factory`, `FactoryRegistry`, `FieldProtector`, `Model`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `Mongo` | `435a3dc0cf9d` |
| `rawmongo:orm/model-definition.js` | `ModelDefinition`, `compileModelDefinition` | `66c51260e8e2` |

## Related pages

- [Null and Missing Values](/docs/1.x/rawmongo/model/casts/null-and-missing-values)
- [Encrypted Fields](/docs/1.x/rawmongo/model/casts/encrypted-fields)

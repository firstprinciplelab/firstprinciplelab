---
id: "rawmongo-validator-raw-node-validator-adapter"
title: "RawNode Validator Adapter"
description: "RawNode Validator Adapter module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "orm"
group: "validator"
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
# RawNode Validator Adapter

RawNode Validator Adapter module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** ORM & Application Data  
> **Section:** Validator  
> **Layer:** model-oriented application data  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The ORM adds Model, QueryBuilder, model definitions, identity planning, write plans, relations, validation, repositories, factories, caching, tenancy, field protection, and generated types without hiding MongoDB semantics.

Within that architecture, **RawNode Validator Adapter** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about rawnode validator adapter. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Validator, RawNodeValidatorAdapter, createRawNodeValidatorAdapter, normalizeRawMongoValidatorSchema, normalizeValidationStrategyResult, Factory } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `orm/validator.js` and is included to show the current contract shape without inventing an API.

````js
if (!rule.validate) continue;
      const validator = typeof rule.validate === "function"
        ? rule.validate
        : (isPlainObject(rule.validate) ? rule.validate.validator : null);
      if (typeof validator !== "function") continue;
      const value = out[path];
      const ok = await validator(value, out);
      if (ok === false) {
        const message = isPlainObject(rule.validate) ? rule.validate.message : null;
        const msg = typeof message === "function" ? message({ path: pathPrefix + path, value }) : message;
        throw new Error(msg || `Validation Error: '${pathPrefix + path}' is invalid.`);
      }
    }
    return out;
  }

  static validateDetailed(doc, schema, options = {}) {
    try {
      return { ok: true, data: this.validate(doc, schema, { ...options, structuredErrors: true }), errors: [] };
    } catch (error) {
      const errors = Array.isArray(error?.errors)
        ? error.errors
        : [{ path: error?.path || null, code: error?.code || "RAWMONGO_VALIDATION_ERROR", message: error?.message || String(error) }];
      return { ok: false, data: null, errors, error };
    }
  }

  static async validateAsyncDetailed(doc, schema, options = {}) {
    try {
      return { ok: true, data: await this.validateAsync(doc, schema, { ...options, structuredErrors: true }), errors: [] };
    } catch (error) {
      const errors = Array.isArray(error?.errors)
        ? error.errors
        : [{ path: error?.path || null, code: error?.code || "RAWMONGO_VALIDATION_ERROR", message: error?.message || String(error) }];
      return { ok: false, data: null, errors, error };
    }
  }

  /**
   * Cast a value according to a normalized rule.
   * This is intentionally conservative to avoid surprising conversions.
   */
  static castValue(value, rule) {
    const type = rule.type;
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `Validator`, `RawNodeValidatorAdapter`, `createRawNodeValidatorAdapter`, `normalizeRawMongoValidatorSchema`, `normalizeValidationStrategyResult`, `Factory`, `FactoryRegistry`, `FieldProtector`, `Model`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `Mongo`, `MongoRepository`, `QueryAst`, `QueryBuilder`, `QueryCacheCoordinator`, `QuerySpecification`.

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

- **Errors:** `RAWMONGO_VALIDATION_ARRAY_LIMIT`, `RAWMONGO_VALIDATION_BLOCKED_KEY`, `RAWMONGO_VALIDATION_CYCLE`, `RAWMONGO_VALIDATION_DEPTH`, `RAWMONGO_VALIDATION_ERROR`, `RAWMONGO_VALIDATION_GETTER`, `RAWMONGO_VALIDATION_INPUT_LIMIT`, `RAWMONGO_VALIDATION_KEY_LIMIT`, `RAWMONGO_VALIDATION_STRING_LIMIT`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/validator.js` | `Validator` | `4d94410b766e` |
| `rawmongo:orm/validation-strategy.js` | `RawNodeValidatorAdapter`, `createRawNodeValidatorAdapter`, `normalizeRawMongoValidatorSchema`, `normalizeValidationStrategyResult` | `361b45a1c70a` |
| `rawmongo:public/orm.js` | `Factory`, `FactoryRegistry`, `FieldProtector`, `Model`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `Mongo` | `435a3dc0cf9d` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |

## Related pages

- [Validation Strategies](/docs/1.x/rawmongo/validator/validation-strategies)
- [Native-First Validation Semantics](/docs/1.x/rawmongo/validator/native-first-validation-semantics)

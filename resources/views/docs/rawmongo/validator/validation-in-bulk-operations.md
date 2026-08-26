---
id: "rawmongo-validator-validation-in-bulk-operations"
title: "Validation in Bulk Operations"
description: "Validation in Bulk Operations module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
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
# Validation in Bulk Operations

Validation in Bulk Operations module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** ORM & Application Data  
> **Section:** Validator  
> **Layer:** model-oriented application data  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The ORM adds Model, QueryBuilder, model definitions, identity planning, write plans, relations, validation, repositories, factories, caching, tenancy, field protection, and generated types without hiding MongoDB semantics.

Within that architecture, **Validation in Bulk Operations** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about validation in bulk operations. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Validator, RawNodeValidatorAdapter, createRawNodeValidatorAdapter, normalizeRawMongoValidatorSchema, normalizeValidationStrategyResult, AbstractCursor } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer C — ORM

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/070-rawnode-validator-integration/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { RawNodeValidatorAdapter } from '#rawmongo/orm';

export async function main() {
  const validator = {
    async validateAsync(data) { return { value: data, errors: [] }; },
  };
  const adapter = new RawNodeValidatorAdapter(validator);
  const schema = { email: { type: String, required: true } };
  const result = await adapter.validateAsync({ email: 'ada@example.test' }, schema);
  assert.equal(result.email, 'ada@example.test');
  await assert.rejects(
    adapter.validateAsync({}, schema),
    (error) => /required/i.test(error.message),
  );
  print('rawnode-validator-integration', result);
}

if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `Validator`, `RawNodeValidatorAdapter`, `createRawNodeValidatorAdapter`, `normalizeRawMongoValidatorSchema`, `normalizeValidationStrategyResult`, `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection`, `CommandDescriptor`, `CommandDescriptorRegistry`.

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

```bash
node --check resources/docs/rawmongo/examples/070-rawnode-validator-integration/index.js
node resources/docs/rawmongo/examples/070-rawnode-validator-integration/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/validator.js` | `Validator` | `4d94410b766e` |
| `rawmongo:orm/validation-strategy.js` | `RawNodeValidatorAdapter`, `createRawNodeValidatorAdapter`, `normalizeRawMongoValidatorSchema`, `normalizeValidationStrategyResult` | `361b45a1c70a` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |
| `rawmongo:operations/bulk.js` | `assertReplacementDocument`, `createBulkWriteResult`, `finalizeBulkWriteResult`, `normalizeBulkOperations`, `planBulkWrite` | `817c691f4620` |

## Related pages

- [Async Validation](/docs/1.x/rawmongo/validator/async-validation)
- [Validation Testing](/docs/1.x/rawmongo/validator/validation-testing)

---
id: "rawmongo-model-compiled-model-definition"
title: "Compiled Model Definition"
description: "Compiled Model Definition module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "orm"
group: "model"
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
# Compiled Model Definition

Compiled Model Definition module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** ORM & Application Data  
> **Section:** Model  
> **Layer:** model-oriented application data  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

The ORM adds Model, QueryBuilder, model definitions, identity planning, write plans, relations, validation, repositories, factories, caching, tenancy, field protection, and generated types without hiding MongoDB semantics.

Within that architecture, **Compiled Model Definition** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about compiled model definition. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Model, ModelDefinition, compileModelDefinition, ModelIdentityPlanner, buildModelIdentityFilter, Factory } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer F — Data Studio

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/090-data-studio-model-contract/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { DataModelDefinition } from '#rawmongo/studio';

export async function main() {
    class UserDefinition extends DataModelDefinition {
  static id = 'users';
  static model = 'App/Models/User';
  static collection = 'users';
  static fields = Object.freeze({ name: Object.freeze({ type: 'string', required: true }), tenant_id: Object.freeze({ type: 'string', required: true }) });
  static indexes = Object.freeze([{ key: Object.freeze({ tenant_id: 1, name: 1 }), options: Object.freeze({ name: 'tenant_name' }) }]);
  static tenancy = Object.freeze({ enabled: true, required: true, field: 'tenant_id' });
}
const definition = UserDefinition.describe();
assert.equal(definition.id, 'users');
assert.equal(definition.tenancy.required, true);
print('data-studio-model-contract', definition);
  }

  if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `Model`, `ModelDefinition`, `compileModelDefinition`, `ModelIdentityPlanner`, `buildModelIdentityFilter`, `Factory`, `FactoryRegistry`, `FieldProtector`, `ModelFactory`, `Mongo`, `MongoRepository`, `QueryAst`, `QueryBuilder`, `QueryCacheCoordinator`, `QuerySpecification`, `RawMongoManager`, `RawMongoTypeGenerator`, `RawNodeValidatorAdapter`.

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

- **Errors:** `RAWMONGO_IMMUTABLE_FIELD`, `RAWMONGO_TENANT_MISMATCH`, `RAWMONGO_TENANT_REQUIRED`

## Testing

```bash
node --check resources/docs/rawmongo/examples/090-data-studio-model-contract/index.js
node resources/docs/rawmongo/examples/090-data-studio-model-contract/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/model.js` | `Model` | `0159a1ed5726` |
| `rawmongo:orm/model-definition.js` | `ModelDefinition`, `compileModelDefinition` | `66c51260e8e2` |
| `rawmongo:orm/identity-planner.js` | `ModelIdentityPlanner`, `buildModelIdentityFilter` | `cf144b422fb7` |
| `rawmongo:public/orm.js` | `Factory`, `FactoryRegistry`, `FieldProtector`, `Model`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `Mongo` | `435a3dc0cf9d` |

## Related pages

- [Collection and Connection Binding](/docs/1.x/rawmongo/model/collection-and-connection-binding)
- [Model Construction and Hydration](/docs/1.x/rawmongo/model/model-construction-and-hydration)

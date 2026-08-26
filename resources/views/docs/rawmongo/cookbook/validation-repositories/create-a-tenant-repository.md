---
id: "rawmongo-cookbook-validation-repositories-create-a-tenant-repository"
title: "Create a tenant repository"
description: "Complete Create a tenant repository through a focused RawMongo recipe with requirements, cleanup, and failure behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "cookbook"
group: "cookbook-validation"
pageType: "how-to"
layer: "cookbook"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/studio"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Create a tenant repository

Complete Create a tenant repository through a focused RawMongo recipe with requirements, cleanup, and failure behavior.

> **Book:** Cookbook  
> **Section:** Validation & Repository Recipes  
> **Layer:** cookbook  
> **Page type:** `how-to`  
> **Stability:** `public`

## What it is

Cookbook pages solve one bounded task. Each recipe declares the layer, profile, topology, ownership, cleanup, expected result, and failure behavior so it can be copied without silently weakening correctness.

Within that architecture, **Create a tenant repository** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this recipe when the named task is the immediate goal. Keep the stated preconditions and cleanup contract intact.

Use this page when the application or operator needs to make a deliberate decision about create a tenant repository. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Validator, MongoRepository, TenantMongoRepository, backfillTemplate, castTemplate, definitionTemplate } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer C — ORM

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/066-tenant-repository/index.js`.

```js
'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';
import { Model, TenantMongoRepository } from '#rawmongo';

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
        const repository = new TenantMongoRepository(CookbookUser, 'tenant-a');
    await repository.create({ name: 'Ada', email: 'ada@example.test' });
    const query = repository.query();
    const ast = query.toAst().toJSON();
    assert.equal(ast.predicate.tenant_id, 'tenant-a');
    print('tenant-repository', { predicate: ast.predicate, security: ast.security });
      });
    }

    if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `Validator`, `MongoRepository`, `TenantMongoRepository`, `backfillTemplate`, `castTemplate`, `definitionTemplate`, `eventTemplate`, `factoryTemplate`, `migrationTemplate`, `modelTemplate`, `observerTemplate`, `projectionTemplate`, `queryTemplate`, `repositoryTemplate`, `schemaTemplate`, `scopeTemplate`, `seedTemplate`, `storyTemplate`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- Public entrypoint and cleanup contracts remain explicit.
- Topology capabilities are verified rather than inferred from profile names.
- Queues, byte buffers, registries, cursors, and background work remain bounded in production profiles.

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
node --check resources/docs/rawmongo/examples/066-tenant-repository/index.js
node resources/docs/rawmongo/examples/066-tenant-repository/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/validator.js` | `Validator` | `4d94410b766e` |
| `rawmongo:orm/repository.js` | `MongoRepository`, `TenantMongoRepository` | `75ebadeeeb29` |
| `rawmongo:studio/generation/DataTemplates.js` | `backfillTemplate`, `castTemplate`, `definitionTemplate`, `eventTemplate`, `factoryTemplate`, `migrationTemplate`, `modelTemplate`, `observerTemplate` | `eaabf794b504` |
| `rawmongo:public/orm.js` | `Factory`, `FactoryRegistry`, `FieldProtector`, `Model`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `Mongo` | `435a3dc0cf9d` |

## Related pages

- [Create a repository](/docs/1.x/rawmongo/cookbook/validation-repositories/create-a-repository)
- [Test a specification](/docs/1.x/rawmongo/cookbook/validation-repositories/test-a-specification)

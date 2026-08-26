---
id: "rawmongo-model-write-plans-increment-and-decrement"
title: "Increment and Decrement"
description: "Understand Increment and Decrement within Write Plans, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "orm"
group: "write-plans"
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
# Increment and Decrement

Understand Increment and Decrement within Write Plans, including topology, correctness, failure, and production behavior.

> **Book:** ORM & Application Data  
> **Section:** Write Plans  
> **Layer:** model-oriented application data  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

The ORM adds Model, QueryBuilder, model definitions, identity planning, write plans, relations, validation, repositories, factories, caching, tenancy, field protection, and generated types without hiding MongoDB semantics.

Within that architecture, **Increment and Decrement** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about increment and decrement. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { WritePlan, writePlan, Model, Factory, FactoryRegistry, FieldProtector } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer C — ORM

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/049-atomic-model-mutations/index.js`.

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
        const user = await CookbookUser.create({ name: 'Ada', email: 'ada@example.test', visits: 1, tags: ['core'] });
    user.increment('visits', 2).addToSet('tags', 'enterprise').push('tags', 'driver').pull('tags', 'core').unset('active');
    await user.save();
    const refreshed = await CookbookUser.query().where('_id', user.id).first();
    assert.equal(refreshed.get('visits'), 3);
    assert.deepEqual([...refreshed.get('tags')].sort(), ['driver', 'enterprise']);
    print('atomic-model-mutations', refreshed.toObject());
      });
    }

    if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `WritePlan`, `writePlan`, `Model`, `Factory`, `FactoryRegistry`, `FieldProtector`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `Mongo`, `MongoRepository`, `QueryAst`, `QueryBuilder`, `QueryCacheCoordinator`, `QuerySpecification`, `RawMongoManager`, `RawMongoTypeGenerator`, `RawNodeValidatorAdapter`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- A database acknowledgement is authoritative and may not be replayed because later cache, codec, observer, tracing, or callback work failed.
- One operation should consume one absolute deadline and one retry budget across selection, checkout, delivery, server wait, and retry backoff.
- Retry decisions must consult command classification and delivery state, not only an error message.

## Failure and delivery semantics

| State | Meaning for application recovery |
| --- | --- |
| `notAdmitted` | RawMongo did not admit the operation to the connection write path. |
| `queued` | The operation entered an outbound queue but was not yet confirmed written. |
| `written` | Bytes were written to the transport; server execution may still be unknown. |
| `possiblyExecuted` | RawMongo has evidence that execution may have occurred. |
| `serverRejected` | MongoDB returned a rejection rather than an acknowledgement. |
| `acknowledged` | MongoDB acknowledged the operation; the database command must not be replayed because later application work failed. |
| `outcomeUnknown` | RawMongo cannot determine the final database outcome; recovery requires idempotency or reconciliation. |

For `possiblyExecuted` or `outcomeUnknown`, recover through idempotency, reconciliation, a durable operation record, or a domain-specific lookup. Do not translate uncertainty into an automatic duplicate write.

## Production considerations

- Set explicit deadlines and propagate `AbortSignal` where the public API accepts it.
- Bound pool, queue, in-flight request, message, cursor, cache, registry, and diagnostic capacities.
- Redact credentials, URIs, commands, protected fields, and tenant-sensitive values before logs or diagnostics leave the process.
- Keep discovery, manifest compilation, source scanning, and file I/O out of request hot paths.
- Close owned clients, sessions, cursors, streams, workers, Studio servers, and change streams during graceful teardown.

## Source-derived operational names

- **Errors:** `RAWMONGO_IMMUTABLE_FIELD`, `RAWMONGO_WRITE_OPERATOR_UNSUPPORTED`, `RAWMONGO_WRITE_PATH_BLOCKED`, `RAWMONGO_WRITE_PATH_CONFLICT`, `RAWMONGO_WRITE_PATH_INVALID`, `RAWMONGO_WRITE_PLAN_EMPTY`, `RAWMONGO_WRITE_PLAN_MIXED_MODES`

## Testing

```bash
node --check resources/docs/rawmongo/examples/049-atomic-model-mutations/index.js
node resources/docs/rawmongo/examples/049-atomic-model-mutations/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/write-plan.js` | `WritePlan`, `writePlan` | `f35c55513654` |
| `rawmongo:orm/model.js` | `Model` | `0159a1ed5726` |
| `rawmongo:public/orm.js` | `Factory`, `FactoryRegistry`, `FieldProtector`, `Model`, `ModelDefinition`, `ModelFactory`, `ModelIdentityPlanner`, `Mongo` | `435a3dc0cf9d` |
| `rawmongo:orm/model-definition.js` | `ModelDefinition`, `compileModelDefinition` | `66c51260e8e2` |

## Related pages

- [Set, Unset, and Rename](/docs/1.x/rawmongo/model/write-plans/set-unset-and-rename)
- [Array Mutations](/docs/1.x/rawmongo/model/write-plans/array-mutations)

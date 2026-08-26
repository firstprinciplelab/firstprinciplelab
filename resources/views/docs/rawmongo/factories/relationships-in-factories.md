---
id: "rawmongo-factories-relationships-in-factories"
title: "Relationships in Factories"
description: "Understand Relationships in Factories within Factories, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "orm"
group: "factories"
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
# Relationships in Factories

Understand Relationships in Factories within Factories, including topology, correctness, failure, and production behavior.

> **Book:** ORM & Application Data  
> **Section:** Factories  
> **Layer:** model-oriented application data  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

The ORM adds Model, QueryBuilder, model definitions, identity planning, write plans, relations, validation, repositories, factories, caching, tenancy, field protection, and generated types without hiding MongoDB semantics.

Within that architecture, **Relationships in Factories** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about relationships in factories. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Factory, FactoryRegistry, ModelFactory, FakerRawMongoBridge, FactoryPreviewManager, DataFactoryRegistry } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer C — ORM

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/068-model-factories/index.js`.

```js
'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';
import { Model, ModelFactory } from '#rawmongo/orm';

class FactoryUser extends Model {
  static collectionName = 'factory_users';
  static schema = Object.freeze({
    name: Object.freeze({ type: String, required: true }),
    email: Object.freeze({ type: String, required: true, lowercase: true }),
    active: Object.freeze({ type: Boolean, default: true }),
  });
  static fillable = Object.freeze(['name', 'email', 'active']);
}

export async function main() {
  return withMemory(async (client) => {
    FactoryUser.setClient(client);
    FactoryUser.setDatabase('rawmongo_cookbook');
    let sequence = 0;
    const factory = new ModelFactory(
      FactoryUser,
      ({ index }) => ({
        name: `User ${index}`,
        email: `user-${++sequence}@example.test`,
        active: true,
      }),
    );
    factory
      .state({ active: false })
      .count(3)
      .afterMaking((record) => { record.set('made', true); })
      .afterCreating((record) => { record.set('created', true); });

    const made = await factory.make();
    const created = await factory.create();
    assert.equal(made.length, 3);
    assert.equal(made.every((record) => record.get('made') === true && record.get('active') === false), true);
    assert.equal(created.every((record) => record.isNew === false && record.get('created') === true), true);
    print('model-factories', {
      made: made.map((record) => record.toObject()),
      created: created.map((record) => record.toObject()),
    });
  });
}

if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `Factory`, `FactoryRegistry`, `ModelFactory`, `FakerRawMongoBridge`, `FactoryPreviewManager`, `DataFactoryRegistry`.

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

## Testing

```bash
node --check resources/docs/rawmongo/examples/068-model-factories/index.js
node resources/docs/rawmongo/examples/068-model-factories/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:orm/factory.js` | `Factory`, `FactoryRegistry`, `ModelFactory` | `c7644f97ecf2` |
| `rawmongo:studio/factories/FakerRawMongoBridge.js` | `FakerRawMongoBridge` | `4f9ec8c0a9c0` |
| `rawmongo:studio/factories/FactoryPreviewManager.js` | `FactoryPreviewManager` | `07d451217990` |
| `rawmongo:studio/factories/DataFactoryRegistry.js` | `DataFactoryRegistry` | `6a10529945c5` |

## Related pages

- [States and Sequences](/docs/1.x/rawmongo/factories/states-and-sequences)
- [Deterministic Data](/docs/1.x/rawmongo/factories/deterministic-data)

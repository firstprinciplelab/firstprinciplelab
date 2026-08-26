---
id: "rawmongo-learn-article-platform-attributes-casts-validation"
title: "Attributes, Casts, and Validation"
description: "Build Attributes, Casts, and Validation through supported, topology-aware RawMongo contracts."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "tutorial"
group: "article-platform"
pageType: "tutorial"
layer: "application"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/orm"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Attributes, Casts, and Validation

Build Attributes, Casts, and Validation through supported, topology-aware RawMongo contracts.

> **Book:** Article Platform Tutorial  
> **Section:** Progressive Tutorial — Article Platform  
> **Layer:** complete application composition  
> **Page type:** `tutorial`  
> **Stability:** `public`

## What it is

The Article Platform tutorial is intentionally cumulative. Each chapter extends one application, preserves earlier decisions, and adds only the topology or operational capability required by the current step.

Within that architecture, **Attributes, Casts, and Validation** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Follow this page in sequence and preserve the setup and cleanup shown here before moving to the next chapter.

Use this page when the application or operator needs to make a deliberate decision about attributes, casts, and validation. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { MongoClient, Collection, Model, QueryBuilder } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer C — ORM

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/045-model-schema-casts-and-defaults/index.js`.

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
        const user = await CookbookUser.create({ name: 'Ada', email: 'ada@example.test', visits: '4' });
    assert.equal(user.get('visits'), 4);
    assert.equal(user.get('active'), true);
    assert.deepEqual(user.get('tags'), []);
    print('model-schema-casts-defaults', user.toObject());
      });
    }

    if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `MongoClient`, `Collection`, `Model`, `QueryBuilder`.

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

- **Errors:** `RAWMONGO_CLIENT_CLOSED`, `RAWMONGO_COLLECTION_BYTE_LIMIT`, `RAWMONGO_COLLECTION_DOCUMENT_LIMIT`, `RAWMONGO_IMMUTABLE_FIELD`, `RAWMONGO_SOLE_MULTIPLE`, `RAWMONGO_SOLE_NOT_FOUND`
- **Events:** `credentialsRotated`, `observerError`, `tlsContextRotated`, `topologyError`

## Testing

```bash
node --check resources/docs/rawmongo/examples/045-model-schema-casts-and-defaults/index.js
node resources/docs/rawmongo/examples/045-model-schema-casts-and-defaults/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:driver/mongo_client.js` | `MongoClient` | `0223323dbdc0` |
| `rawmongo:driver/collection.js` | `Collection` | `cdcd2373b0a1` |
| `rawmongo:orm/model.js` | `Model` | `0159a1ed5726` |
| `rawmongo:orm/builder.js` | `QueryBuilder` | `7ddd00749d8a` |

## Related pages

- [Create the Article Model](/docs/1.x/rawmongo/learn/article-platform/model)
- [Query with `QueryBuilder`](/docs/1.x/rawmongo/learn/article-platform/query-builder)

---
id: "rawmongo-schema-terminology-desired-state-schema"
title: "Desired-State Schema"
description: "Understand Desired-State Schema within Schema Terminology, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "schema"
group: "schema-terminology"
pageType: "concept"
layer: "schema"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/migrations"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Desired-State Schema

Understand Desired-State Schema within Schema Terminology, including topology, correctness, failure, and production behavior.

> **Book:** Schema & Migrations  
> **Section:** Schema Terminology  
> **Layer:** schema evolution and migrations  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

Schema and migration tooling treats database evolution as desired state plus controlled execution. Plans, checksums, leases, fencing, manifests, deployment barriers, online phases, and durable backfills prevent unsafe concurrent or partially applied changes.

Within that architecture, **Desired-State Schema** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about desired-state schema. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { RawMongoSchemaDefinition, SchemaLoader, SchemaSynchronizer, applyCollectionOptions, Blueprint, Schema } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Complete runnable example

Layer E — Schema and Migration Tooling

**Topology gate:** No live MongoDB server is required; the example uses pure contracts or the first-party memory runtime.

The complete example is installed at `resources/docs/rawmongo/examples/075-desired-state-schema/index.js`.

```js
'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { Blueprint } from '#rawmongo/migrations';

export async function main() {
    const blueprint = new Blueprint('users');
blueprint.string('name').index();
blueprint.string('email').unique({ name: 'users_email_unique' });
blueprint.date('expires_at').ttl(0);
blueprint.validator({ $jsonSchema: { bsonType: 'object', required: ['name', 'email'] } });
const desired = blueprint.export();
assert.equal(blueprint.collectionName, 'users');
assert.equal(desired.some((index) => index.options.name === 'users_email_unique'), true);
print('desired-state-schema', desired);
  }

  if (isMain(import.meta.url)) await main();
```

The example’s failure contract is: Assertions fail the process with a non-zero exit code. Live examples return a structured skip result when the integration URI or required topology capability is absent. Database errors retain their RawMongo error name, code, phase, delivery state, and commit status when supplied by the runtime.

## How it works

The mapped implementation exposes or defines these relevant symbols: `RawMongoSchemaDefinition`, `SchemaLoader`, `SchemaSynchronizer`, `applyCollectionOptions`, `Blueprint`, `Schema`, `SchemaManager`, `normalizeIndexSpec`, `ModelDefinition`, `compileModelDefinition`, `SchemaGenerator`, `collection`, `connection`, `database`, `define`, `id`, `name`, `renderSchemaSource`.

RawMongo carries operation context, deadlines, topology selection, resource admission, and observability through the lower layers. Higher layers add model, transaction, schema, or Studio semantics without discarding the underlying MongoDB result and failure model.

## Correctness guarantees

- Schema and operational changes must be planned, bounded, observable, and verifiable before compatibility is removed.
- Leases and fencing protect ownership; stale workers must not advance durable state.

## Failure and delivery semantics

Reads, metadata operations, and local compilation can still fail because of cancellation, deadlines, selection, checkout, network, server, decode, validation, configuration, or policy errors. Preserve the RawMongo error code, phase, topology evidence, and cause when translating errors at an application boundary.

## Production considerations

- Set explicit deadlines and propagate `AbortSignal` where the public API accepts it.
- Bound pool, queue, in-flight request, message, cursor, cache, registry, and diagnostic capacities.
- Redact credentials, URIs, commands, protected fields, and tenant-sensitive values before logs or diagnostics leave the process.
- Keep discovery, manifest compilation, source scanning, and file I/O out of request hot paths.
- Close owned clients, sessions, cursors, streams, workers, Studio servers, and change streams during graceful teardown.
- Relevant source-read environment keys: `MONGO_SCHEMA_PATH`.

## Source-derived operational names

- **Errors:** `RAWMONGO_SCHEMA_NAME_REQUIRED`

## Testing

```bash
node --check resources/docs/rawmongo/examples/075-desired-state-schema/index.js
node resources/docs/rawmongo/examples/075-desired-state-schema/index.js
```

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:schema/index.js` | `RawMongoSchemaDefinition`, `SchemaLoader`, `SchemaSynchronizer`, `applyCollectionOptions` | `d5e1e65e1df5` |
| `rawmongo:migration/schema.js` | `Blueprint`, `Schema`, `SchemaManager`, `normalizeIndexSpec` | `27fbecf6334d` |
| `rawmongo:orm/model-definition.js` | `ModelDefinition`, `compileModelDefinition` | `66c51260e8e2` |
| `rawmongo:generation/SchemaGenerator.js` | `SchemaGenerator`, `collection`, `connection`, `database`, `define`, `id`, `name`, `renderSchemaSource` | `2a6f012adc67` |

## Related pages

- [MongoDB Collection Validator](/docs/1.x/rawmongo/schema/terminology/mongo-db-collection-validator)
- [Schema Facade](/docs/1.x/rawmongo/schema)

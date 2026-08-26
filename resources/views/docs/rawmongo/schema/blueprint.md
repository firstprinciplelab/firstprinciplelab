---
id: "rawmongo-schema-blueprint"
title: "Blueprint"
description: "Blueprint module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "schema"
group: "schema"
pageType: "module"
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
# Blueprint

Blueprint module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Schema & Migrations  
> **Section:** Schema & Blueprint  
> **Layer:** schema evolution and migrations  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

Schema and migration tooling treats database evolution as desired state plus controlled execution. Plans, checksums, leases, fencing, manifests, deployment barriers, online phases, and durable backfills prevent unsafe concurrent or partially applied changes.

Within that architecture, **Blueprint** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about blueprint. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { Blueprint, Schema, SchemaManager, normalizeIndexSpec, RawMongoSchemaDefinition, SchemaLoader } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `migration/schema.js` and is included to show the current contract shape without inventing an API.

````js
_columnProxy(column) {
    const blueprint = this;
    return Object.freeze({
      index(options = {}) { blueprint.index(column, options); return blueprint; },
      unique(options = {}) { blueprint.unique(column, options); return blueprint; },
      ttl(seconds = 0, options = {}) { blueprint.ttl(column, seconds, options); return blueprint; },
    });
  }

  export() { return this.indexes.map(normalizeIndexSpec); }

  async build(options = {}) {
    if (this.indexes.length === 0) return [];
    const manager = options.manager instanceof SchemaManager
      ? options.manager
      : (this.manager || Schema._manager(options));
    const collection = manager.collection(this.collectionName, options);
    const created = [];
    const logger = options.logger || manager.logger;

    for (const raw of this.indexes) {
      const specification = normalizeIndexSpec(raw);
      try {
        if (!options.dryRun) await collection.createIndex(specification.key, specification.options);
        created.push(specification);
        logger?.debug?.('RawMongo index prepared', {
          collection: this.collectionName,
          index: specification.options.name,
          dryRun: options.dryRun === true,
        });
      } catch (error) {
        if (options.failFast) throw error;
        logger?.warn?.('RawMongo index creation failed', {
          collection: this.collectionName,
          index: specification.options.name,
          error: error?.message || String(error),
        });
      }
    }
    return created;
  }
}
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `Blueprint`, `Schema`, `SchemaManager`, `normalizeIndexSpec`, `RawMongoSchemaDefinition`, `SchemaLoader`, `SchemaSynchronizer`, `applyCollectionOptions`.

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

- **Errors:** `RAWMONGO_SCHEMA_BLUEPRINT_INVALID`, `RAWMONGO_SCHEMA_COLLECTION_MISMATCH`, `RAWMONGO_SCHEMA_DEFINITION_REQUIRED`, `RAWMONGO_SCHEMA_DEPTH_LIMIT`, `RAWMONGO_SCHEMA_DESTRUCTIVE_FLAG_REQUIRED`, `RAWMONGO_SCHEMA_DISCOVERY_FAILED`, `RAWMONGO_SCHEMA_DUPLICATE_COLLECTION`, `RAWMONGO_SCHEMA_DUPLICATE_ID`, `RAWMONGO_SCHEMA_DUPLICATE_INDEX`, `RAWMONGO_SCHEMA_ERROR`, `RAWMONGO_SCHEMA_EXPORT_INVALID`, `RAWMONGO_SCHEMA_FILE_LIMIT`, `RAWMONGO_SCHEMA_FILE_TOO_LARGE`, `RAWMONGO_SCHEMA_FORCE_REQUIRED`, `RAWMONGO_SCHEMA_IDENTIFIER_INVALID`, `RAWMONGO_SCHEMA_IMPORT_FAILED`, `RAWMONGO_SCHEMA_INDEXES_INVALID`, `RAWMONGO_SCHEMA_INVALID`, `RAWMONGO_SCHEMA_NOT_FOUND`, `RAWMONGO_SCHEMA_OPTIONS_INVALID`, `RAWMONGO_SCHEMA_PATH_INVALID`, `RAWMONGO_SCHEMA_RECREATE_REQUIRED`, `RAWMONGO_SCHEMA_REFERENCE_INVALID`, `RAWMONGO_SCHEMA_REFERENCE_REQUIRED`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:migration/schema.js` | `Blueprint`, `Schema`, `SchemaManager`, `normalizeIndexSpec` | `27fbecf6334d` |
| `rawmongo:schema/index.js` | `RawMongoSchemaDefinition`, `SchemaLoader`, `SchemaSynchronizer`, `applyCollectionOptions` | `d5e1e65e1df5` |
| `rawmongo:schema/SchemaSynchronizer.js` | `SchemaSynchronizer` | `4da496eb3534` |
| `rawmongo:schema/SchemaLoader.js` | `RawMongoSchemaDefinition`, `SchemaLoader`, `applyCollectionOptions` | `6548235364e1` |

## Related pages

- [SchemaManager](/docs/1.x/rawmongo/schema/schema-manager)
- [Collections](/docs/1.x/rawmongo/schema/collections)

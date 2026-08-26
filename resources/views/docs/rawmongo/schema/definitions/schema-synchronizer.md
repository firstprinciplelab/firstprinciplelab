---
id: "rawmongo-schema-definitions-schema-synchronizer"
title: "SchemaSynchronizer"
description: "Understand SchemaSynchronizer within Schema Definitions, including topology, correctness, failure, and production behavior."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "schema"
group: "schema-definitions"
pageType: "concept"
layer: "schema"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/studio"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# SchemaSynchronizer

Understand SchemaSynchronizer within Schema Definitions, including topology, correctness, failure, and production behavior.

> **Book:** Schema & Migrations  
> **Section:** Schema Definitions  
> **Layer:** schema evolution and migrations  
> **Page type:** `concept`  
> **Stability:** `public`

## What it is

Schema and migration tooling treats database evolution as desired state plus controlled execution. Plans, checksums, leases, fencing, manifests, deployment barriers, online phases, and durable backfills prevent unsafe concurrent or partially applied changes.

Within that architecture, **SchemaSynchronizer** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page to reason about design and correctness; it may describe several APIs rather than introduce one callable surface.

Use this page when the application or operator needs to make a deliberate decision about schemasynchronizer. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { RawMongoSchemaDefinition, SchemaLoader, applyCollectionOptions, SchemaSynchronizer, DataSchemaDefinition } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `schema/SchemaLoader.js` and is included to show the current contract shape without inventing an API.

````js
collectionOptions: stableClone(this.collectionOptions),
      metadata: stableClone(this.metadata),
    };
  }
}

export class SchemaLoader {
  constructor(source = null, options = {}) {
    this.source = source;
    this.root = resolveProjectRoot(source, options);
    this.directory = this.resolveDirectory(options.path || options.directory || options.schemasPath || process.env.MONGO_SCHEMA_PATH || 'database/schemas');
    this.recursive = options.recursive !== false;
    this.followSymlinks = options.followSymlinks === true;
    this.allowOutsideDirectory = options.allowOutsideDirectory === true;
    this.maxFiles = Math.max(1, Number(options.maxFiles) || 5_000);
    this.maxDepth = Math.max(0, Number(options.maxDepth) || 32);
    this.maxFileBytes = Math.max(1_024, Number(options.maxFileBytes) || 2 * 1024 * 1024);
  }

  resolveDirectory(value) {
    const raw = String(value || 'database/schemas').trim();
    const absolute = path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(this.root, normalizePathSegment(raw));
    if (!inside(this.root, absolute)) {
      throw generationError(`Schema directory escapes the project root: ${absolute}`, 'RAWMONGO_SCHEMA_PATH_INVALID');
    }
    return absolute;
  }

  async list(options = {}) {
    const files = [];
    await walkSchemas(this.directory, {
      recursive: options.recursive ?? this.recursive,
      followSymlinks: options.followSymlinks ?? this.followSymlinks,
      maxFiles: options.maxFiles || this.maxFiles,
      maxDepth: options.maxDepth ?? this.maxDepth,
      root: this.root,
      directoryRoot: this.directory,
      visited: new Set(),
    }, files, 0);
    return Object.freeze(files.sort((left, right) => left.localeCompare(right)));
  }

  async resolve(reference, options = {}) {
    const input = String(reference || '').normalize('NFKC').trim();
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `RawMongoSchemaDefinition`, `SchemaLoader`, `applyCollectionOptions`, `SchemaSynchronizer`, `DataSchemaDefinition`.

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
| `rawmongo:schema/SchemaLoader.js` | `RawMongoSchemaDefinition`, `SchemaLoader`, `applyCollectionOptions` | `6548235364e1` |
| `rawmongo:schema/SchemaSynchronizer.js` | `SchemaSynchronizer` | `4da496eb3534` |
| `rawmongo:studio/contracts/DataSchemaDefinition.js` | `DataSchemaDefinition` | `4badc61e2fd0` |
| `rawmongo:schema/index.js` | `RawMongoSchemaDefinition`, `SchemaLoader`, `SchemaSynchronizer`, `applyCollectionOptions` | `d5e1e65e1df5` |

## Related pages

- [Definition Limits and Path Safety](/docs/1.x/rawmongo/schema/definitions/definition-limits-and-path-safety)
- [Schema Validation](/docs/1.x/rawmongo/schema/definitions/schema-validation)

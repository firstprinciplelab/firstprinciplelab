---
id: "rawmongo-data-studio-registry-and-discovery"
title: "Registry and Discovery"
description: "Registry and Discovery module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "studio"
group: "studio-intro"
pageType: "module"
layer: "studio"
stability: "public"
contentStatus: published
topology: ["standalone", "replica-set", "sharded", "load-balanced"]
capabilities: []
imports: ["#rawmongo", "#rawmongo/studio"]
sourceRevision: "f8c8c8d59c1630d0abc54c0892c65a4bb0df5f29a8eb722c09001af88c83c0f1"
bsonRevision: "7ee534038a561b31ad9837f0dad5389d630d087fde908d3ce6f47c0815ba7d24"
lastVerified: "2026-08-12T17:19:37+00:00"
---
# Registry and Discovery

Registry and Discovery module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Data Studio  
> **Section:** Data Studio — Introduction  
> **Layer:** Data Studio control plane  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

Data Studio is a design and operational control plane over RawMongo. It discovers definitions, compiles manifests, analyzes models and schemas, previews factories and seeds, plans migrations, inspects caches and outboxes, and exposes a guarded local server.

Within that architecture, **Registry and Discovery** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about registry and discovery. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { DataStudioManager, createDataStudio, installDataStudio, DataDefinitionRegistry, ModelDiscovery } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `studio/DataStudioManager.js` and is included to show the current contract shape without inventing an API.

````js
import path from 'node:path';
import { rm } from 'node:fs/promises';
import defaultConfig from '../../../config/data-studio.js';
import { bool, clone, redact, resolveService, rootOf } from './support/index.js';
import { DataDefinitionRegistry } from './registry/DataDefinitionRegistry.js';
import { DataStoryLoader } from './registry/DataStoryLoader.js';
import { ModelDiscovery } from './registry/ModelDiscovery.js';
import { DataPresetRegistry } from './generation/DataPresetRegistry.js';
import { DataGenerator } from './generation/DataGenerator.js';
import { DataManifestCompiler } from './compiler/DataManifestCompiler.js';
import { DataManifestManager } from './manifest/DataManifestManager.js';
import { DataDefinitionValidator } from './validation/DataDefinitionValidator.js';
import { DataLintReport } from './validation/DataLintReport.js';
import { RelationGraphAnalyzer } from './analysis/RelationGraphAnalyzer.js';
import { SchemaDriftAnalyzer } from './analysis/SchemaDriftAnalyzer.js';
import { IndexCoverageAnalyzer } from './analysis/IndexCoverageAnalyzer.js';
import { ModelSchemaParityAnalyzer } from './analysis/ModelSchemaParityAnalyzer.js';
import { QueryPlanAnalyzer } from './analysis/QueryPlanAnalyzer.js';
import { SeedSafetyAnalyzer } from './analysis/SeedSafetyAnalyzer.js';
import { DataFactoryRegistry } from './factories/DataFactoryRegistry.js';
import { FakerRawMongoBridge } from './factories/FakerRawMongoBridge.js';
import { FactoryPreviewManager } from './factories/FactoryPreviewManager.js';
import { SeedSafetyPolicy } from './seeding/SeedSafetyPolicy.js';
import { SeedExecutionJournal } from './seeding/SeedExecutionJournal.js';
import { SeedRunner } from './seeding/SeedRunner.js';
import { MigrationPlanner } from './migrations/MigrationPlanner.js';
import { MigrationVerifier } from './migrations/MigrationVerifier.js';
import { BackfillCoordinator } from './migrations/BackfillCoordinator.js';
import { DataCacheInspector } from './cache/DataCacheInspector.js';
import { QueryCacheDiagnostics } from './cache/QueryCacheDiagnostics.js';
import { OutboxDiagnostics } from './events/OutboxDiagnostics.js';
import { DataModelInspector } from './models/DataModelInspector.js';
import { ModelRuntimeDiagnostics } from './models/ModelRuntimeDiagnostics.js';
import { SlowQueryInspector } from './queries/SlowQueryInspector.js';
import { QueryBenchmarkRunner } from './queries/QueryBenchmarkRunner.js';
import { CollectionInspector } from './schemas/CollectionInspector.js';
import { IndexInspector } from './schemas/IndexInspector.js';
import { SchemaApplyGuard } from './schemas/SchemaApplyGuard.js';
import { DataScenarioRunner } from './testing/DataScenarioRunner.js';
import { DataSnapshotManager } from './testing/DataSnapshotManager.js';
import { DataStudioServer } from './preview/DataStudioServer.js';
import { DataMutationDeniedError } from './errors/DataStudioError.js';

export class DataStudioManager {
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `DataStudioManager`, `createDataStudio`, `installDataStudio`, `DataDefinitionRegistry`, `ModelDiscovery`.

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

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:studio/DataStudioManager.js` | `DataStudioManager`, `createDataStudio` | `ec41894b26f1` |
| `rawmongo:studio/index.js` | `installDataStudio` | `e071e85f8b5f` |
| `rawmongo:studio/registry/DataDefinitionRegistry.js` | `DataDefinitionRegistry` | `090df139aa52` |
| `rawmongo:studio/registry/ModelDiscovery.js` | `ModelDiscovery` | `197717975062` |

## Related pages

- [DataStudioManager](/docs/1.x/rawmongo/data-studio/data-studio-manager)
- [Read-Only and Mutation Modes](/docs/1.x/rawmongo/data-studio/read-only-and-mutation-modes)

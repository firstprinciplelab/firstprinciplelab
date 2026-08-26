---
id: "rawmongo-data-studio-studio-profiles-and-limits"
title: "Studio Profiles and Limits"
description: "Studio Profiles and Limits module hub: capabilities, lifecycle, guarantees, examples, operations, and reference."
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
# Studio Profiles and Limits

Studio Profiles and Limits module hub: capabilities, lifecycle, guarantees, examples, operations, and reference.

> **Book:** Data Studio  
> **Section:** Data Studio — Introduction  
> **Layer:** Data Studio control plane  
> **Page type:** `module`  
> **Stability:** `public`

## What it is

Data Studio is a design and operational control plane over RawMongo. It discovers definitions, compiles manifests, analyzes models and schemas, previews factories and seeds, plans migrations, inspects caches and outboxes, and exposes a guarded local server.

Within that architecture, **Studio Profiles and Limits** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this module hub to choose the correct public surface, lifecycle, examples, operations guidance, and reference pages.

Use this page when the application or operator needs to make a deliberate decision about studio profiles and limits. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { DataStudioManager, createDataStudio, installDataStudio, DataDefinitionRegistry, RAWMONGO_PROFILES, normalizeRawMongoOptions } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `studio/DataStudioManager.js` and is included to show the current contract shape without inventing an API.

````js
this.manifest = options.manifest || new DataManifestManager({ app: this.app, root: this.root, path: this.config.manifest.path, compiler: this.compiler, registry: this.registry });
    const generation = resolveService(this.app, ['console.generation'], null);
    this.generator = options.generator || new DataGenerator({ app: this.app, root: this.root, generation, presets: this.presets });
    this.factories = options.factories || new DataFactoryRegistry({ limit: this.config.limits.definitions });
    this.factoriesBridge = options.factoriesBridge || new FakerRawMongoBridge({ app: this.app, registry: this.factories });
    this.factoryPreview = new FactoryPreviewManager({ bridge: this.factoriesBridge, max: this.config.limits.factoryPreview });
    const seedPolicy = new SeedSafetyPolicy({ allowProduction: this.config.safety.allowProductionSeed, maxRecords: this.config.limits.seedRecords, requireReason: this.config.safety.requireReason });
    const seedJournal = new SeedExecutionJournal({ app: this.app, root: this.root, path: this.config.storage.seedJournals });
    this.seedRunner = new SeedRunner({ policy: seedPolicy, journal: seedJournal, factories: this.factoriesBridge });
    this.migrationPlanner = new MigrationPlanner();
    this.migrationVerifier = new MigrationVerifier();
    this.backfills = new BackfillCoordinator();
    this.analyzers = Object.freeze({ relations: new RelationGraphAnalyzer(), drift: new SchemaDriftAnalyzer(), indexes: new IndexCoverageAnalyzer(), parity: new ModelSchemaParityAnalyzer(), query: new QueryPlanAnalyzer(), seed: new SeedSafetyAnalyzer() });
    this.cache = new DataCacheInspector({ app: this.app });
    this.queryCache = new QueryCacheDiagnostics({ app: this.app });
    this.outbox = new OutboxDiagnostics({ app: this.app });
    this.models = new DataModelInspector();
    this.modelRuntime = new ModelRuntimeDiagnostics();
    this.slowQueries = new SlowQueryInspector({ app: this.app });
    this.queryBenchmarks = new QueryBenchmarkRunner();
    this.collections = new CollectionInspector({ manager: this.mongo() });
    this.indexInspector = new IndexInspector({ manager: this.mongo() });
    this.schemaGuard = new SchemaApplyGuard({ allowDestructive: false, requireReason: this.config.safety.requireReason });
    this.scenarios = new DataScenarioRunner({ stories: this.stories, validator: this.validator });
    this.snapshots = new DataSnapshotManager({ app: this.app, root: this.root, path: this.config.storage.snapshots });
    this.startedAt = Date.now();
    this.counters = { manifests: 0, validations: 0, generations: 0, previews: 0, errors: 0 };
    this._server = null;
  }

  mongo() { return this.mongoManager || resolveService(this.app, ['mongo.manager','mongo','rawmongo'], null); }
  async discover(options = {}) { const definitions = await this.registry.discover(options); this._registerFactories(definitions); return definitions; }
  _registerFactories(records) { for (const record of records) { const definition = record.definition; if (definition.kind === 'model' && definition.factory && !this.factories.get(definition.id)) { try { this.factories.register(definition.id, definition.factory); } catch {} } if (definition.kind === 'factory' && definition.factory && !this.factories.get(definition.id)) { try { this.factories.register(definition.id, definition.factory); } catch {} } } }
  async list(kind = null, options = {}) { await this.discover(options); return Object.freeze(this.registry.list(kind).map((record) => record.definition)); }
  async show(kind, id, options = {}) { await this.discover(options); return this.registry.require(id, kind).definition; }

  async validate(id = null, options = {}) {
    await this.discover({ refresh: options.refresh }); this.counters.validations++;
    const records = options.all || !id ? this.registry.list() : [this.registry.require(id, options.kind || null)];
    const results = records.map((record) => ({ key: record.key, ...this.validator.validate(record, options) }));
    return Object.freeze({ ok: results.every((entry) => entry.ok), results: Object.freeze(results) });
  }

  relationGraph(models) { return this.analyzers.relations.analyze(models); }
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `DataStudioManager`, `createDataStudio`, `installDataStudio`, `DataDefinitionRegistry`, `RAWMONGO_PROFILES`, `normalizeRawMongoOptions`, `rawMongoProfile`.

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
| `rawmongo:config/profiles.js` | `RAWMONGO_PROFILES`, `normalizeRawMongoOptions`, `rawMongoProfile` | `eace06fe5cf8` |

## Related pages

- [Read-Only and Mutation Modes](/docs/1.x/rawmongo/data-studio/read-only-and-mutation-modes)
- [DataDefinition](/docs/1.x/rawmongo/data-studio/definitions/data-definition)

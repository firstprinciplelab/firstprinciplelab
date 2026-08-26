---
id: "rawmongo-data-studio-cli-generators"
title: "Generators"
description: "Reference the source-derived RawMongo contracts for Generators."
format: docs
layout: layouts/docs
modules: ["/assets/js/docs/rawmongo-page.js"]
assets: ["/assets/css/docs/rawmongo.css"]
book: "studio"
group: "studio-cli"
pageType: "reference"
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
# Generators

Reference the source-derived RawMongo contracts for Generators.

> **Book:** Data Studio  
> **Section:** Data Studio CLI  
> **Layer:** Data Studio control plane  
> **Page type:** `reference`  
> **Stability:** `public`

## What it is

Data Studio is a design and operational control plane over RawMongo. It discovers definitions, compiles manifests, analyzes models and schemas, previews factories and seeds, plans migrations, inspects caches and outboxes, and exposes a guarded local server.

Within that architecture, **Generators** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page for exact source-derived names and shapes. Behavioral guarantees are linked to the corresponding handbook pages.

Use this page when the application or operator needs to make a deliberate decision about generators. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { DataStudioCommand, createDataStudioCommands, RawMongoDoctorCommand, RawMongoAuditVerifyCommand, RawMongoCommand, RawMongoConnectionsCommand } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `studio/console/DataStudioCommands.js` and is included to show the current contract shape without inventing an API.

````js
['make:data-test','make:data-test {name} {--collection=} {--dry-run} {--diff} {--force}','Generate a Data Studio contract test.','test'],
];

function generationHandler(kind) { return async ({ input, manager }) => { const name = input._[0] || option(input,'name'); if (!name) throw new TypeError('A data artifact name is required.'); return await manager.generate(kind, name, { preset: option(input,'preset') || 'default', collection: option(input,'collection'), tenant: bool(option(input,'tenant')), cache: bool(option(input,'cache')), schema: bool(option(input,'schema')), migration: bool(option(input,'migration')), factory: bool(option(input,'factory')), seed: bool(option(input,'seed','seeder')), repository: bool(option(input,'repository')), observer: bool(option(input,'observer')), validator: bool(option(input,'validator')), event: bool(option(input,'event')), story: kind === 'story' ? (input._[1] || 'default') : bool(option(input,'story')), storyName: kind === 'story' ? (input._[1] || 'default') : 'default', test: bool(option(input,'test')), all: bool(option(input,'all')), dryRun: bool(option(input,'dry-run','dryRun')), diff: option(input,'diff') !== false, force: bool(option(input,'force')) }); }; }

export function createDataStudioCommands({ manager } = {}) {
  const commands = GENERATORS.map(([name, signature, description, kind]) => new DataStudioCommand({ name, signature, description, manager, handler: generationHandler(kind) }));
  const add = (name, signature, description, handler, meta = {}) => commands.push(new DataStudioCommand({ name, signature, description, manager, handler, metadata: meta }));
  add('db:studio:doctor','db:studio:doctor {--require-manifest} {--refresh}','Diagnose Data Studio definitions, manifests, schema parity, indexes, relations, and runtime.', async ({ input, manager }) => manager.doctor({ requireManifest: bool(option(input,'require-manifest')), refresh: bool(option(input,'refresh')) }));
  add('db:studio:health','db:studio:health','Inspect Data Studio readiness.', async ({ manager }) => manager.health());
  add('db:studio:metrics','db:studio:metrics','Inspect bounded Data Studio metrics.', async ({ manager }) => ({ ok: true, metrics: manager.metrics() }));
  add('db:validate','db:validate {name?} {--all} {--strict} {--refresh}','Validate one or all Data Studio definitions.', async ({ input, manager }) => manager.validate(input._[0], { all: bool(option(input,'all')), strict: bool(option(input,'strict'), true), refresh: bool(option(input,'refresh')) }));
  add('db:lint','db:lint {--refresh}','Run model/schema/index/relation/seed safety linting.', async ({ input, manager }) => manager.lint({ refresh: bool(option(input,'refresh')) }));

  add('db:models','db:models {--refresh}','List compiled Data Studio models.', async ({ input, manager }) => ({ ok: true, models: await manager.list('model', { refresh: bool(option(input,'refresh')) }) }));
  add('db:model:show','db:model:show {name}','Show one compiled model contract.', async ({ input, manager }) => ({ ok: true, model: await manager.show('model', input._[0]) }));
  add('db:model:validate','db:model:validate {name}','Validate one model contract.', async ({ input, manager }) => manager.validate(input._[0], { kind: 'model' }));
  add('db:model:contract','db:model:contract {name}','Inspect model, schema, index, factory, validator, cache, and event contracts.', async ({ input, manager }) => ({ ok: true, model: manager.compiler.models.compile(await manager.show('model', input._[0])) }));

  add('db:relations','db:relations {model?}','List model relationships.', async ({ input, manager }) => { const models = input._[0] ? [await manager.show('model', input._[0])] : await manager.list('model'); return manager.relationGraph(models); });
  add('db:relation:graph','db:relation:graph','Build the model relation graph.', async ({ manager }) => manager.relationGraph(await manager.list('model', { refresh: true })));
  add('db:relation:validate','db:relation:validate {model?}','Validate model relation targets and tenancy boundaries.', async ({ input, manager }) => { const models = input._[0] ? [await manager.show('model', input._[0])] : await manager.list('model'); return manager.relationGraph(models); });
  add('db:relation:indexes','db:relation:indexes {model}','Inspect relation and tenancy index coverage.', async ({ input, manager }) => manager.analyzers.indexes.analyze(await manager.show('model', input._[0])));

  add('db:schemas','db:schemas','List desired-state schema definitions.', async ({ manager }) => ({ ok: true, schemas: await manager.list('schema') }));
  add('db:schema:show','db:schema:show {name}','Show one desired-state schema definition.', async ({ input, manager }) => ({ ok: true, schema: await manager.show('schema', input._[0]) }));
  add('db:schema:inspect','db:schema:inspect {collection} {--connection=} {--database=}','Inspect an actual MongoDB collection.', async ({ input, manager }) => manager.schemaInspect(input._[0], { connection: option(input,'connection'), database: option(input,'database') }));
  add('db:schema:diff','db:schema:diff {name} {--connection=} {--database=}','Compare a desired model/schema contract with MongoDB.', async ({ input, manager }) => manager.schemaPlan(input._[0], { connection: option(input,'connection'), database: option(input,'database') }));
  add('db:schema:plan','db:schema:plan {name} {--connection=} {--database=}','Build a safe schema migration plan.', async ({ input, manager }) => manager.schemaPlan(input._[0], { connection: option(input,'connection'), database: option(input,'database') }));
  add('db:schema:apply','db:schema:apply {name} {--connection=} {--database=} {--destructive} {--reason=} {--apply}','Apply a reviewed schema plan.', async ({ input, manager }) => { manager.assertMutation('schema:apply', { apply: bool(option(input,'apply')), reason: option(input,'reason') }); return manager.schemaApply(input._[0], { connection: option(input,'connection'), database: option(input,'database'), destructive: bool(option(input,'destructive')), reason: option(input,'reason'), apply: true, allowMutation: true }); });

  add('db:indexes','db:indexes {collection}','List collection indexes.', async ({ input, manager }) => manager.indexes(input._[0], { connection: option(input,'connection') }));
  add('db:index:coverage','db:index:coverage {model}','Inspect model index coverage.', async ({ input, manager }) => manager.analyzers.indexes.analyze(await manager.show('model', input._[0])));
  add('db:index:plan','db:index:plan {model}','Build an index coverage plan.', async ({ input, manager }) => { const result = manager.analyzers.indexes.analyze(await manager.show('model', input._[0])); return { ok: true, mutation: false, ...result }; });
  add('db:index:apply','db:index:apply {model} {--reason=} {--apply}','Apply reviewed missing indexes.', async ({ input, manager }) => { manager.assertMutation('index:apply', { apply: bool(option(input,'apply')), reason: option(input,'reason') }); const model = await manager.show('model', input._[0]); const schema = resolveService(manager.app, ['mongo.schema.manager','database.schema'], null); if (!schema?.table) throw new Error('Schema manager unavailable.'); return await schema.table(model.collection, (collection) => { for (const index of model.indexes || []) collection.index(index.key || index, index.options || {}); }, { failFast: true }); });

  add('db:migrations','db:migrations','Inspect migration status.', async ({ manager }) => { const migrator = manager.mongo()?.migrator?.(); return { ok: Boolean(migrator), status: redact(await (migrator?.status?.() ?? [])) }; });
  add('db:migration:show','db:migration:show {name}','Show one migration status record.', async ({ input, manager }) => { const migrator = manager.mongo()?.migrator?.(); const status = await (migrator?.status?.() ?? []); return { ok: true, migration: status.find?.((entry) => entry.name === input._[0]) || null }; });
  add('db:migrate:plan','db:migrate:plan','Build a migration execution plan.', async ({ manager }) => { const migrator = manager.mongo()?.migrator?.(); return { ok: Boolean(migrator), pending: redact(await (migrator?.pending?.() ?? migrator?.status?.() ?? [])) }; });
  add('db:migrate:verify','db:migrate:verify','Verify migration state and lease readiness.', async ({ manager }) => manager.migrationVerifier.verify({ migrator: manager.mongo()?.migrator?.() }));
  add('db:migrate:repair','db:migrate:repair {--reason=} {--apply}','Repair migration metadata after explicit review.', async ({ input, manager }) => { manager.assertMutation('migrate:repair', { apply: bool(option(input,'apply')), reason: option(input,'reason') }); const migrator = manager.mongo()?.migrator?.(); if (!migrator?.repair) throw new Error('Migration repair is unavailable.'); return await migrator.repair({ reason: option(input,'reason') }); });
  add('db:migrate:lock','db:migrate:lock','Inspect the migration lease.', async ({ manager }) => ({ ok: true, lease: redact(await (manager.mongo()?.migrator?.()?.lease?.status?.() ?? null)) }));
  add('db:migrate:unlock','db:migrate:unlock {--reason=} {--apply}','Release a stale migration lease.', async ({ input, manager }) => { manager.assertMutation('migrate:unlock', { apply: bool(option(input,'apply')), reason: option(input,'reason') }); const lease = manager.mongo()?.migrator?.()?.lease; if (!lease?.release) throw new Error('Migration lease release is unavailable.'); return await lease.release({ reason: option(input,'reason'), force: true }); });
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `DataStudioCommand`, `createDataStudioCommands`, `RawMongoDoctorCommand`, `RawMongoAuditVerifyCommand`, `RawMongoCommand`, `RawMongoConnectionsCommand`, `RawMongoConsoleServiceProvider`, `RawMongoDescriptorsCommand`, `RawMongoFlightCommand`, `RawMongoHealthCommand`, `RawMongoMakeMigrationCommand`, `RawMongoMakeSchemaCommand`, `RawMongoMetricsCommand`, `RawMongoMigrateCommand`, `RawMongoMigrationStatusCommand`, `RawMongoMigrationValidateCommand`, `RawMongoOutboxStatusCommand`, `RawMongoRefreshCommand`.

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
- Relevant source-read environment keys: `APP_ENV`, `MONGO_SCHEMA_PATH`, `NODE_ENV`.

## Source-derived operational names

- **Errors:** `RAWMONGO_AUDIT_LEDGER_REQUIRED`, `RAWMONGO_CLIENT_REQUIRED`, `RAWMONGO_MIGRATION_NAME_REQUIRED`, `RAWMONGO_SCHEMA_COLLECTION_REQUIRED`, `RAWMONGO_SCHEMA_NAME_REQUIRED`, `RAWMONGO_SCHEMA_PLAN_STRICT_FAILED`, `RAWMONGO_SCHEMA_REFERENCE_REQUIRED`, `RAWMONGO_TYPE_MODELS_REQUIRED`
- **Commands:** `db:cache:generations`, `db:cache:invalidate`, `db:cache:model`, `db:cache:status`, `db:clear`, `db:config`, `db:connections`, `db:events`, `db:factories`, `db:factory:preview`, `db:factory:show`, `db:factory:validate`, `db:index:apply`, `db:index:coverage`, `db:index:plan`, `db:indexes`, `db:lint`, `db:manifest:build`, `db:manifest:diff`, `db:manifest:fingerprint`, `db:manifest:verify`, `db:migrate:lock`, `db:migrate:plan`, `db:migrate:repair`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:studio/console/DataStudioCommands.js` | `DataStudioCommand`, `createDataStudioCommands` | `2cde44694b42` |
| `rawmongo:studio/console/index.js` | `DataStudioCommand`, `createDataStudioCommands` | `fa21cd96f5e1` |
| `rawmongo:cli/doctor.js` | `RawMongoDoctorCommand` | `f7f624e27dd2` |
| `rawmongo:cli/commands.js` | `RawMongoAuditVerifyCommand`, `RawMongoCommand`, `RawMongoConnectionsCommand`, `RawMongoConsoleServiceProvider`, `RawMongoDescriptorsCommand`, `RawMongoFlightCommand`, `RawMongoHealthCommand`, `RawMongoMakeMigrationCommand` | `db240d551c68` |

## Related pages

- [Studio Shutdown](/docs/1.x/rawmongo/data-studio/server/studio-shutdown)
- [Models and Relations](/docs/1.x/rawmongo/data-studio/cli/models-and-relations)

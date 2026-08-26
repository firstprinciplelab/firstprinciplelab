---
id: "rawmongo-data-studio-cli-models-and-relations"
title: "Models and Relations"
description: "Reference the source-derived RawMongo contracts for Models and Relations."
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
# Models and Relations

Reference the source-derived RawMongo contracts for Models and Relations.

> **Book:** Data Studio  
> **Section:** Data Studio CLI  
> **Layer:** Data Studio control plane  
> **Page type:** `reference`  
> **Stability:** `public`

## What it is

Data Studio is a design and operational control plane over RawMongo. It discovers definitions, compiles manifests, analyzes models and schemas, previews factories and seeds, plans migrations, inspects caches and outboxes, and exposes a guarded local server.

Within that architecture, **Models and Relations** is the focused contract documented by this page. The source map below is authoritative for the exact implementation names; the surrounding guidance explains ownership, topology, failure, and production consequences.

## When to use it

Use this page for exact source-derived names and shapes. Behavioral guarantees are linked to the corresponding handbook pages.

Use this page when the application or operator needs to make a deliberate decision about models and relations. Prefer the linked higher-level public entrypoint over importing an internal implementation file directly.

## Requirements and topology

This page is catalogued for `standalone`, `replica-set`, `sharded`, `load-balanced`. A listed topology is an environment boundary, not a promise that every optional MongoDB feature is available. Capability requirements: No additional named capability is declared by the catalog for this page.

The caller must also own or borrow the required RawMongo client, database, collection, model, session, cursor, stream, migration lease, or Studio manager according to the layer. Cleanup responsibility remains explicit even when an application service provider performs it during teardown.

## Smallest correct entry point

```js
import { DataStudioCommand, createDataStudioCommands, AbstractCursor, Admin, AggregationCursor, AuditTrail } from '#rawmongo';
```

This import block is derived from the mapped source files. Choose the narrowest public subpath that contains the required symbol in the application’s current import map.

## Source-derived implementation shape

The following excerpt comes from `studio/console/DataStudioCommands.js` and is included to show the current contract shape without inventing an API.

````js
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

  add('db:factories','db:factories','List Data Studio factories.', async ({ manager }) => { await manager.discover(); return { ok: true, factories: manager.factories.list() }; });
  add('db:factory:show','db:factory:show {name}','Show a factory contract.', async ({ input, manager }) => { await manager.discover(); return { ok: true, factory: manager.factories.list().find((entry) => entry.name === input._[0]) || null }; });
  add('db:factory:preview','db:factory:preview {name} {--count=1}','Preview bounded synthetic records.', async ({ input, manager }) => manager.factoryPreviewOf(input._[0], { count: Number(option(input,'count') || 1) }));
  add('db:factory:validate','db:factory:validate {name}','Validate factory availability and synthetic policy.', async ({ input, manager }) => { await manager.discover(); const value = manager.factories.get(input._[0]); return { ok: Boolean(value), name: input._[0], className: value?.name || null, synthetic: value?.synthetic !== false }; });

  add('db:seeds','db:seeds','List seed definitions.', async ({ manager }) => ({ ok: true, seeds: await manager.list('seed') }));
  add('db:seed:plan','db:seed:plan {name} {--count=10} {--tenant=}','Build a non-mutating seed plan.', async ({ input, manager }) => { const seed = await manager.show('seed', input._[0]); return { ok: true, plan: manager.seedRunner.plan(seed, { count: Number(option(input,'count') || 10), tenant: option(input,'tenant') }) }; });
  add('db:seed:run','db:seed:run {name} {--count=10} {--tenant=} {--reason=} {--apply}','Run a guarded seed.', async ({ input, manager }) => { manager.assertMutation('seed:run', { apply: bool(option(input,'apply')), reason: option(input,'reason') }); const record = manager.registry.require(input._[0], 'seed'); return await manager.seedRunner.run(record.target || record.definition, { app: manager.app, count: Number(option(input,'count') || 10), tenant: option(input,'tenant'), reason: option(input,'reason'), allowProduction: bool(option(input,'production')), allowMutation: true }); });
  add('db:seed:journal','db:seed:journal {id}','Inspect one seed journal.', async ({ input, manager }) => ({ ok: true, journal: await manager.seedRunner.journal.read(input._[0]) }));
  add('db:seed:verify','db:seed:verify {name}','Validate seed environment and safety.', async ({ input, manager }) => manager.analyzers.seed.analyze(await manager.show('seed', input._[0]), { environment: process.env.APP_ENV || process.env.NODE_ENV, production: ['production','prod'].includes(String(process.env.APP_ENV || process.env.NODE_ENV).toLowerCase()), allowProduction: manager.config.safety.allowProductionSeed }));

  add('db:queries','db:queries','List reusable query definitions.', async ({ manager }) => ({ ok: true, queries: await manager.list('query') }));
  add('db:query:show','db:query:show {name}','Show one query definition.', async ({ input, manager }) => ({ ok: true, query: await manager.show('query', input._[0]) }));
````

## How it works

The mapped implementation exposes or defines these relevant symbols: `DataStudioCommand`, `createDataStudioCommands`, `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque`, `ChangeStream`, `ClientSession`, `Collection`, `CommandDescriptor`, `CommandDescriptorRegistry`, `Connection`, `ConnectionPool`, `Db`.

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
- Relevant source-read environment keys: `APP_ENV`, `NODE_ENV`.

## Source-derived operational names

- **Commands:** `db:cache:generations`, `db:cache:invalidate`, `db:cache:model`, `db:cache:status`, `db:clear`, `db:config`, `db:connections`, `db:events`, `db:factories`, `db:factory:preview`, `db:factory:show`, `db:factory:validate`, `db:index:apply`, `db:index:coverage`, `db:index:plan`, `db:indexes`, `db:lint`, `db:manifest:build`, `db:manifest:diff`, `db:manifest:fingerprint`, `db:manifest:verify`, `db:migrate:lock`, `db:migrate:plan`, `db:migrate:repair`

## Testing

Validate the public import, execute the smallest behavior against the required topology, assert result/error metadata, and close all owned resources. Offline tests may verify parsing, planning, manifests, and in-memory adapters; live connectivity, transactions, change streams, TLS, authentication, and topology failover require the matching MongoDB deployment.

## Source map

| Canonical source | Detected contract surface | Revision |
| --- | --- | --- |
| `rawmongo:studio/console/DataStudioCommands.js` | `DataStudioCommand`, `createDataStudioCommands` | `2cde44694b42` |
| `rawmongo:studio/console/index.js` | `DataStudioCommand`, `createDataStudioCommands` | `fa21cd96f5e1` |
| `rawmongo:index.js` | `AbstractCursor`, `Admin`, `AggregationCursor`, `AuditTrail`, `AuthMechanismRegistry`, `Binary`, `Blueprint`, `BoundedDeque` | `a005761f9c9d` |
| `rawmongo:studio/models/ModelRuntimeDiagnostics.js` | `ModelRuntimeDiagnostics` | `ce8433bc088c` |

## Related pages

- [Generators](/docs/1.x/rawmongo/data-studio/cli/generators)
- [Schemas and Indexes](/docs/1.x/rawmongo/data-studio/cli/schemas-and-indexes)

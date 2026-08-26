'use strict';

import { bool, inputOf, option, output, redact, resolveService } from '../support/index.js';

const DESTRUCTIVE = new Set(['db:schema:apply','db:index:apply','db:migrate:repair','db:migrate:unlock','db:seed:run','db:cache:invalidate','db:outbox:replay','db:clear']);
const BACKGROUND = new Set(['db:outbox:work','db:studio']);
const LISTENER = new Set(['db:studio']);
const NO_BOOT_PREFIXES = ['make:data-'];
const STATIC = new Set(['db:studio:doctor','db:studio:health','db:studio:metrics','db:validate','db:lint','db:models','db:model:show','db:model:validate','db:model:contract','db:relations','db:relation:graph','db:relation:validate','db:relation:indexes','db:schemas','db:schema:show','db:factories','db:factory:show','db:factory:preview','db:factory:validate','db:seeds','db:seed:plan','db:queries','db:query:show','db:manifest:build','db:manifest:verify','db:manifest:diff','db:manifest:fingerprint','db:optimize','db:stories','db:story:show','db:scenario','db:snapshots','db:config']);

function metadata(name, overrides = {}) {
  const generator = NO_BOOT_PREFIXES.some((prefix) => name.startsWith(prefix));
  const noBoot = generator || STATIC.has(name);
  const listener = LISTENER.has(name); const background = BACKGROUND.has(name); const destructive = DESTRUCTIVE.has(name);
  return {
    name, namespace: name.split(':')[0], boot: noBoot ? 'none' : 'application', requires: noBoot ? [] : ['mongo','bson'], optional: ['faker','cache','redis','events','validator','logger'],
    processMode: listener || background ? 'long-running' : 'finite', allowTransportStart: listener, allowTransportAutoStart: false, allowBackgroundStart: background, allowBackgroundAutoStart: false,
    destructive, remoteAllowed: !destructive && !listener && !background, lock: destructive ? { enabled: true, key: name, ttlMs: 60_000 } : null,
    sensitiveOptions: ['token','uri','password','secret','data','filter','pipeline'], outputFormats: ['text','json'], ...overrides,
  };
}

export class DataStudioCommand {
  constructor({ name, signature = name, description = '', manager, handler, metadata: overrides = {} }) { this.name = name; this.signature = signature; this.description = description; this.manager = manager; this.handler = handler; const meta = metadata(name, overrides); Object.assign(this, meta); this.meta = meta; }
  async handle(payload = {}, io = null) { const input = inputOf(payload); const value = await this.handler({ input, io, manager: this.manager, command: this }); return output(io, value); }
  async run(payload = {}, io = null) { return this.handle(payload, io); }
}

const GENERATORS = [
  ['make:data-model','make:data-model {name} {--preset=default} {--collection=} {--tenant} {--cache} {--schema} {--migration} {--factory} {--seed} {--repository} {--observer} {--validator} {--event} {--story} {--test} {--all} {--dry-run} {--diff} {--force}','Generate a complete RawMongo model feature.','data-model'],
  ['make:data-schema','make:data-schema {name} {--collection=} {--tenant} {--dry-run} {--diff} {--force}','Generate a desired-state RawMongo schema.','schema'],
  ['make:data-migration','make:data-migration {name} {--collection=} {--tenant} {--dry-run} {--diff} {--force}','Generate a context-injected RawMongo migration.','migration'],
  ['make:data-definition','make:data-definition {name} {--collection=} {--tenant} {--cache} {--dry-run} {--diff} {--force}','Generate a Data Studio model definition.','definition'],
  ['make:data-factory','make:data-factory {name} {--tenant} {--dry-run} {--diff} {--force}','Generate a RawNode Faker/RawMongo factory.','factory'],
  ['make:data-seed','make:data-seed {name} {--dry-run} {--diff} {--force}','Generate a bounded idempotent data seed.','seed'],
  ['make:data-repository','make:data-repository {name} {--dry-run} {--diff} {--force}','Generate a RawMongo repository.','repository'],
  ['make:data-observer','make:data-observer {name} {--dry-run} {--diff} {--force}','Generate a model observer.','observer'],
  ['make:data-validator','make:data-validator {name} {--tenant} {--dry-run} {--diff} {--force}','Generate a data validator contract.','validator'],
  ['make:data-event','make:data-event {name} {--dry-run} {--diff} {--force}','Generate a model domain event.','event'],
  ['make:data-query','make:data-query {name} {--dry-run} {--diff} {--force}','Generate a reusable query definition.','query'],
  ['make:data-projection','make:data-projection {name} {--dry-run} {--diff} {--force}','Generate an event projection definition.','projection'],
  ['make:data-scope','make:data-scope {name} {--dry-run} {--diff} {--force}','Generate a reusable model query scope.','scope'],
  ['make:data-cast','make:data-cast {name} {--dry-run} {--diff} {--force}','Generate a custom RawMongo cast.','cast'],
  ['make:data-backfill','make:data-backfill {name} {--collection=} {--dry-run} {--diff} {--force}','Generate a resumable backfill definition.','backfill'],
  ['make:data-story','make:data-story {subject} {story=default} {--tenant} {--dry-run} {--diff} {--force}','Generate a deterministic data story.','story'],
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
  add('db:query:explain','db:query:explain {name}','Explain and analyze a query definition.', async ({ input, manager }) => manager.queryExplain(input._[0]));
  add('db:query:lint','db:query:lint {name}','Lint a query plan.', async ({ input, manager }) => manager.queryExplain(input._[0]));
  add('db:query:benchmark','db:query:benchmark {name} {--iterations=10}','Benchmark a query definition with bounded iterations.', async ({ input, manager }) => { const definition = await manager.show('query', input._[0]); const model = definition.model; if (!model?.query) return { ok: false, error: 'model-query-unavailable' }; return manager.queryBenchmarks.run(() => model.query().where?.(definition.filter || {}).limit?.(definition.limit || 100).get?.(), { iterations: Math.min(Number(option(input,'iterations') || 10), manager.config.limits.queryBenchmarkIterations) }); });
  add('db:slow-queries','db:slow-queries','Inspect slow RawMongo command telemetry.', async ({ manager }) => manager.slowQueries.inspect());

  add('db:cache:status','db:cache:status','Inspect RawMongo query-cache and L2 status.', async ({ manager }) => ({ ok: true, cache: manager.cache.inspect(), queryCache: manager.queryCache.inspect() }));
  add('db:cache:model','db:cache:model {model}','Inspect one model cache policy.', async ({ input, manager }) => ({ ok: true, model: input._[0], policy: (await manager.show('model', input._[0])).cache, runtime: manager.cache.inspect(input._[0]) }));
  add('db:cache:invalidate','db:cache:invalidate {model} {--reason=} {--apply}','Invalidate model query-cache generations.', async ({ input, manager }) => { manager.assertMutation('cache:invalidate', { apply: bool(option(input,'apply')), reason: option(input,'reason') }); const cache = resolveService(manager.app, ['mongo.cache.coordinator','mongo.cache'], null); if (!cache?.invalidateModel && !cache?.invalidate) throw new Error('Cache invalidation is unavailable.'); return await (cache.invalidateModel?.(input._[0]) ?? cache.invalidate?.(input._[0])); });
  add('db:cache:generations','db:cache:generations','Inspect query-cache generations.', async ({ manager }) => manager.cache.generations());

  add('db:observers','db:observers','List model observers.', async ({ manager }) => ({ ok: true, observers: await manager.list('observer') }));
  add('db:events','db:events {model?}','List model event contracts.', async ({ input, manager }) => { const models = input._[0] ? [await manager.show('model', input._[0])] : await manager.list('model'); return { ok: true, events: models.map((model) => ({ model: model.id, events: model.events })) }; });
  add('db:uow:doctor','db:uow:doctor','Diagnose RawMongo Unit of Work services.', async ({ manager }) => ({ ok: Boolean(resolveService(manager.app, ['mongo.unit-of-work','rawmongo.unit-of-work'], null)), unitOfWork: redact(resolveService(manager.app, ['mongo.unit-of-work','rawmongo.unit-of-work'], null)?.snapshot?.() || null) }));
  add('db:outbox:status','db:outbox:status','Inspect RawMongo/Events outbox status.', async ({ manager }) => manager.outbox.status());
  add('db:outbox:failed','db:outbox:failed','List failed outbox entries.', async ({ manager }) => manager.outbox.failed());
  add('db:outbox:replay','db:outbox:replay {id} {--reason=} {--apply}','Replay one failed outbox entry.', async ({ input, manager }) => { manager.assertMutation('outbox:replay', { apply: bool(option(input,'apply')), reason: option(input,'reason') }); return manager.outbox.replay(input._[0], { reason: option(input,'reason') }); });
  add('db:outbox:work','db:outbox:work {--once}','Run the explicit Data outbox worker.', async ({ input, manager }) => { const worker = resolveService(manager.app, ['mongo.outbox.worker','events.outbox.publisher'], null); if (!worker) throw new Error('Outbox worker is unavailable.'); if (bool(option(input,'once'))) return await (worker.flush?.() ?? worker.tick?.()); return await worker.start?.({ signal: input.raw?.signal || input.raw?.abortSignal }); }, { processMode: 'long-running', allowBackgroundStart: true, remoteAllowed: false });

  add('db:manifest:build','db:manifest:build {--write} {--refresh}','Compile the deterministic Data Studio manifest.', async ({ input, manager }) => bool(option(input,'write')) ? manager.writeManifest({ refresh: bool(option(input,'refresh')) }) : manager.buildManifest({ refresh: bool(option(input,'refresh')) }));
  add('db:manifest:verify','db:manifest:verify {--required}','Verify the stored Data Studio manifest.', async ({ input, manager }) => manager.verifyManifest({ required: bool(option(input,'required')) }));
  add('db:manifest:diff','db:manifest:diff','Compare stored and current Data Studio manifests.', async ({ manager }) => manager.manifest.diff({ profile: manager.config.profile, refresh: true }));
  add('db:manifest:fingerprint','db:manifest:fingerprint','Print the current Data Studio build fingerprint.', async ({ manager }) => { const manifest = await manager.buildManifest({ refresh: true }); return { ok: true, buildId: manifest.buildId }; });
  add('db:optimize','db:optimize','Validate and persist the production Data Studio manifest.', async ({ manager }) => { const validation = await manager.validate(null, { all: true, strict: true, refresh: true }); if (!validation.ok) return { ok: false, validation }; return await manager.writeManifest({ refresh: false }); });

  add('db:stories','db:stories {subject?}','List deterministic data stories.', async ({ input, manager }) => { await manager.stories.discover(); return { ok: true, stories: manager.stories.list(input._[0]) }; });
  add('db:story:show','db:story:show {subject} {story=default}','Show one deterministic data story.', async ({ input, manager }) => ({ ok: true, story: await manager.stories.get(input._[0], input._[1] || 'default') }));
  add('db:scenario','db:scenario {subject} {story=default}','Run a deterministic data scenario.', async ({ input, manager }) => manager.scenarios.run(input._[0], input._[1] || 'default'));
  add('db:snapshots','db:snapshots {subject} {story=default} {--update}','Compare or update a data snapshot.', async ({ input, manager }) => { const record = await manager.stories.get(input._[0], input._[1] || 'default'); return manager.snapshots.compare(input._[0], input._[1] || 'default', record.value, { update: bool(option(input,'update')) }); });

  add('db:config','db:config','Print redacted Data Studio configuration.', async ({ manager }) => ({ ok: true, config: manager.configSnapshot() }));
  add('db:connections','db:connections','Inspect RawMongo connections.', async ({ manager }) => ({ ok: true, connections: redact(manager.mongo()?.connections?.() || manager.mongo()?.snapshot?.()?.connections || []) }));
  add('db:topology','db:topology','Inspect RawMongo topology.', async ({ manager }) => ({ ok: true, topology: redact(manager.mongo()?.snapshot?.()?.topology || manager.mongo()?.topology?.() || null) }));
  add('db:pool','db:pool','Inspect RawMongo connection-pool state.', async ({ manager }) => ({ ok: true, pool: redact(manager.mongo()?.snapshot?.()?.pool || null) }));
  add('db:clear','db:clear {--reason=} {--apply}','Clear Data Studio preview and snapshot caches.', async ({ input, manager }) => manager.clear({ apply: bool(option(input,'apply')), reason: option(input,'reason') }));
  add('db:studio','db:studio {--host=127.0.0.1} {--port=0} {--token=}','Start the explicit token-protected local Data Studio.', async ({ input, manager }) => { const server = manager.studio({ host: option(input,'host'), port: option(input,'port') == null ? undefined : Number(option(input,'port')), token: option(input,'token') }); const signal = input.raw?.signal || input.raw?.abortSignal || null; const address = await server.start({ signal }); if (signal) await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true })); return address; }, { processMode: 'long-running', allowTransportStart: true, allowBackgroundStart: true, remoteAllowed: false });
  return Object.freeze(commands);
}
export default createDataStudioCommands;

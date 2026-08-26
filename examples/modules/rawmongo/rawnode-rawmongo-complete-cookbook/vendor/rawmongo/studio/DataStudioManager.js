'use strict';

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
  constructor(options = {}) {
    this.app = options.app || null;
    this.mongoManager = options.mongoManager || options.manager || null;
    this.provider = options.provider || null;
    this.root = rootOf(this.app, options.root);
    this.config = mergeConfig(defaultConfig, options.config || readConfig(this.app));
    this.registry = options.registry || new DataDefinitionRegistry({ app: this.app, root: this.root, paths: this.config.paths.definitions, maxDefinitions: this.config.limits.definitions });
    this.stories = options.stories || new DataStoryLoader({ app: this.app, root: this.root, paths: this.config.paths.stories, maxStories: this.config.limits.stories });
    this.modelDiscovery = new ModelDiscovery({ app: this.app, root: this.root, paths: this.config.paths.models, limit: this.config.limits.definitions });
    this.presets = options.presets || new DataPresetRegistry();
    this.validator = options.validator || new DataDefinitionValidator();
    this.compiler = options.compiler || new DataManifestCompiler();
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
  async lint(options = {}) {
    await this.discover({ refresh: options.refresh }); const report = new DataLintReport('data-studio');
    for (const record of this.registry.list()) report.merge(this.validator.validate(record, options));
    const modelRecords = this.registry.list('model');
    report.merge(this.relationGraph(modelRecords));
    for (const record of modelRecords) {
      const coverage = this.analyzers.indexes.analyze(record);
      for (const missing of coverage.missing) report.add(this.config.safety.failOnMissingIndex ? 'error' : 'warning', 'DATA_INDEX_COVERAGE_MISSING', `Missing index coverage for ${record.id}.`, missing);
    }
    return Object.freeze({ ...report.toJSON(), relationGraph: this.relationGraph(modelRecords) });
  }

  async buildManifest(options = {}) { this.counters.manifests++; return await this.manifest.build({ ...options, profile: this.config.profile }); }
  async writeManifest(options = {}) { const manifest = await this.buildManifest(options); return await this.manifest.write({ manifest }); }
  async verifyManifest(options = {}) { return await this.manifest.verify({ required: options.required ?? this.config.manifest.required }); }

  async generate(kind, name, options = {}) { this.counters.generations++; return await this.generator.generate(kind, name, options); }
  async factoryPreviewOf(name, options = {}) { await this.discover(); const record = this.registry.get(name, 'model') || this.registry.get(name, 'factory'); const factory = record?.definition?.factory || this.factories.get(name); if (!factory) throw new Error(`Factory unavailable: ${name}`); return await this.factoryPreview.preview(factory, options); }

  async schemaInspect(name, options = {}) { this.collections.manager = this.mongo(); return await this.collections.inspect(name, options); }
  async indexes(name, options = {}) { this.indexInspector.manager = this.mongo(); return await this.indexInspector.inspect(name, options); }
  async schemaPlan(name, options = {}) { const desired = await this.show('model', name, options).catch(async () => await this.show('schema', name, options)); const actual = await this.schemaInspect(desired.collection || name, options); const drift = this.analyzers.drift.analyze(desired.schema || desired, actual); return this.migrationPlanner.plan({ name: `schema:${name}`, collection: desired.collection || name, connection: options.connection, database: options.database, changes: drift.changes }); }
  async schemaApply(name, options = {}) { const plan = await this.schemaPlan(name, options); this.schemaGuard.assert(plan, options); const synchronizer = resolveService(this.app, ['rawmongo.schema.synchronizer','mongo.schema.synchronizer'], null); if (!synchronizer?.sync) throw new Error('RawMongo schema synchronizer is unavailable.'); return await synchronizer.sync(name, { ...options, apply: true }); }

  async queryExplain(name, options = {}) { const definition = await this.show('query', name, options); const model = definition.model || (definition.modelName ? resolveService(this.app, [definition.modelName], null) : null); const query = typeof model?.query === 'function' ? model.query() : null; if (!query) return Object.freeze({ ok: false, query: definition, error: 'model-query-unavailable' }); let builder = query; for (const [field, value] of Object.entries(definition.filter || {})) builder = builder.where?.(field, value) || builder; if (definition.sort) builder = builder.orderBy?.(definition.sort) || builder; if (definition.limit) builder = builder.limit?.(definition.limit) || builder; const explain = await (builder.explain?.(options) ?? builder.toCollection?.()?.find?.(definition.filter || {}).explain?.()); return Object.freeze({ ok: true, definition, explain: redact(explain), analysis: this.analyzers.query.analyze(explain || {}, options.policy || {}) }); }

  runtimeSnapshot() { const mongo = this.mongo(); return Object.freeze({ available: Boolean(mongo), manager: redact(mongo?.snapshot?.() || null), health: redact(mongo?.health?.() || null) }); }
  configSnapshot() { return redact(this.config); }
  metrics() { return Object.freeze({ uptimeMs: Date.now() - this.startedAt, definitions: this.registry.size(), stories: this.stories.records?.size || 0, ...this.counters }); }
  async health() { const manifest = this.config.manifest.required ? await this.verifyManifest({ required: true }).catch((error) => ({ ok: false, error: error.message })) : { ok: true, required: false }; return Object.freeze({ ok: this.config.enabled && manifest.ok !== false, enabled: this.config.enabled, profile: this.config.profile, manifest, registry: this.registry.snapshot(), runtime: this.runtimeSnapshot() }); }
  async doctor(options = {}) { try { await this.discover({ refresh: options.refresh }); const validation = await this.validate(null, { all: true, strict: true }); const lint = await this.lint(); const manifest = options.requireManifest ? await this.verifyManifest({ required: true }) : await this.manifest.verify({ required: false }); return Object.freeze({ ok: validation.ok && lint.ok && manifest.ok !== false, health: await this.health(), validation, lint, manifest, runtime: this.runtimeSnapshot(), config: this.configSnapshot() }); } catch (error) { this.counters.errors++; return Object.freeze({ ok: false, error: { name: error.name, code: error.code || null, message: error.message } }); } }

  assertMutation(operation, options = {}) { if (!this.config.safety.cliMutations && options.allowMutation !== true) throw new DataMutationDeniedError(operation, { reason: 'DATA_STUDIO_CLI_MUTATIONS is disabled' }); if (this.config.safety.requireReason && !options.reason) throw new DataMutationDeniedError(operation, { reason: 'A mutation reason is required' }); if (options.apply !== true) throw new DataMutationDeniedError(operation, { reason: '--apply is required' }); return true; }
  async clear(options = {}) { this.assertMutation('clear', options); await Promise.all([this.config.storage.previews, this.config.storage.snapshots].map((relative) => rm(path.resolve(this.root, relative), { recursive: true, force: true }))); return { ok: true, cleared: [this.config.storage.previews, this.config.storage.snapshots] }; }
  studio(options = {}) { if (!this._server) this._server = new DataStudioServer({ manager: this, host: options.host || this.config.studio.host, port: options.port ?? this.config.studio.port, token: options.token, readOnly: this.config.studio.readOnly, allowRemote: options.allowRemote ?? this.config.studio.allowRemote }); return this._server; }
  async close() { await this._server?.close?.(); this._server = null; }
}

function readConfig(app) { const config = resolveService(app, ['config'], null); try { return config?.get?.('data-studio') || config?.get?.('dataStudio') || {}; } catch { return {}; } }
function mergeConfig(base, overrides) { const output = clone(base); for (const [key, value] of Object.entries(overrides || {})) output[key] = value && typeof value === 'object' && !Array.isArray(value) && output[key] && typeof output[key] === 'object' ? { ...output[key], ...value } : value; return output; }
export function createDataStudio(options = {}) { return new DataStudioManager(options); }
export default DataStudioManager;

'use strict';

const TRUE = new Set(['1','true','yes','on','enabled']);
const FALSE = new Set(['0','false','no','off','disabled']);
function bool(name, fallback = false) { const value = process.env[name]; if (value == null || value === '') return fallback; const normalized = String(value).trim().toLowerCase(); if (TRUE.has(normalized)) return true; if (FALSE.has(normalized)) return false; return fallback; }
function int(name, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) { const value = Number(process.env[name]); return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback; }
function csv(name, fallback = []) { const value = process.env[name]; if (value == null || value === '') return [...fallback]; return [...new Set(String(value).split(',').map((entry) => entry.trim()).filter(Boolean))]; }
const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
const production = ['production','prod'].includes(environment);

export default Object.freeze({
  enabled: bool('DATA_STUDIO_ENABLED', true),
  profile: process.env.DATA_STUDIO_PROFILE || (production ? 'production' : 'enterprise'),
  paths: Object.freeze({
    definitions: csv('DATA_STUDIO_DEFINITIONS_PATHS', [
      'app/Data/Definitions',
      'app/Data/Queries',
      'app/Data/Projections',
      'app/Data/Backfills',
      'app/Factories',
      'app/Seeds',
      'app/Observers',
      'database/backfills',
    ]),
    models: csv('DATA_STUDIO_MODELS_PATHS', ['app/Models']),
    schemas: csv('DATA_STUDIO_SCHEMAS_PATHS', ['database/schemas']),
    migrations: csv('DATA_STUDIO_MIGRATIONS_PATHS', ['database/migrations']),
    factories: csv('DATA_STUDIO_FACTORIES_PATHS', ['app/Factories','database/factories']),
    seeds: csv('DATA_STUDIO_SEEDS_PATHS', ['app/Seeds','database/seeders']),
    observers: csv('DATA_STUDIO_OBSERVERS_PATHS', ['app/Observers']),
    stories: csv('DATA_STUDIO_STORIES_PATHS', ['resources/data/stories']),
  }),
  manifest: Object.freeze({
    enabled: bool('DATA_STUDIO_MANIFEST_ENABLED', true),
    required: bool('DATA_STUDIO_MANIFEST_REQUIRED', production),
    verifyOnBoot: bool('DATA_STUDIO_MANIFEST_VERIFY_ON_BOOT', production),
    path: process.env.DATA_STUDIO_MANIFEST_PATH || 'storage/framework/data-studio/manifests/data-studio.json',
  }),
  safety: Object.freeze({
    strict: bool('DATA_STUDIO_STRICT', production),
    failOnSchemaDrift: bool('DATA_STUDIO_FAIL_ON_SCHEMA_DRIFT', production),
    failOnMissingIndex: bool('DATA_STUDIO_FAIL_ON_MISSING_INDEX', false),
    failOnUnsafeRelation: bool('DATA_STUDIO_FAIL_ON_UNSAFE_RELATION', production),
    allowProductionSeed: bool('DATA_STUDIO_SEED_PRODUCTION', false),
    allowProductionExport: bool('DATA_STUDIO_EXPORT_PRODUCTION', false),
    cliMutations: bool('DATA_STUDIO_CLI_MUTATIONS', false),
    requireReason: bool('DATA_STUDIO_REQUIRE_REASON', true),
  }),
  limits: Object.freeze({
    definitions: int('DATA_STUDIO_MAX_DEFINITIONS', 4096, 1),
    stories: int('DATA_STUDIO_MAX_STORIES', 10000, 1),
    manifestBytes: int('DATA_STUDIO_MAX_MANIFEST_BYTES', 16 * 1024 * 1024, 1024),
    factoryPreview: int('DATA_STUDIO_MAX_FACTORY_PREVIEW', 1000, 1, 100000),
    seedRecords: int('DATA_STUDIO_MAX_SEED_RECORDS', 1_000_000, 1),
    relationEdges: int('DATA_STUDIO_MAX_RELATION_EDGES', 16384, 1),
    queryBenchmarkIterations: int('DATA_STUDIO_MAX_QUERY_BENCHMARK_ITERATIONS', 10000, 1),
  }),
  studio: Object.freeze({
    host: process.env.DATA_STUDIO_HOST || '127.0.0.1',
    port: int('DATA_STUDIO_PORT', 0, 0, 65535),
    requireToken: bool('DATA_STUDIO_REQUIRE_TOKEN', true),
    readOnly: bool('DATA_STUDIO_READ_ONLY', true),
    allowRemote: bool('DATA_STUDIO_ALLOW_REMOTE', false),
  }),
  storage: Object.freeze({
    previews: process.env.DATA_STUDIO_PREVIEW_PATH || 'storage/framework/data-studio/previews',
    snapshots: process.env.DATA_STUDIO_SNAPSHOT_PATH || 'storage/framework/data-studio/snapshots',
    seedJournals: process.env.DATA_STUDIO_SEED_JOURNAL_PATH || 'storage/framework/data-studio/seed-journals',
  }),
});

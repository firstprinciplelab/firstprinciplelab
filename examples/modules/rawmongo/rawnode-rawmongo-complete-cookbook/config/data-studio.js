'use strict';

/**
 * Cookbook application extension.
 * The uploaded DataStudioManager imports config/data-studio.js, while that file
 * is not included in the uploaded RawMongo bundle. This configuration supplies
 * the exact object paths consumed by the current manager without changing Core.
 */
export default Object.freeze({
  enabled: process.env.DATA_STUDIO_ENABLED !== 'false',
  profile: process.env.DATA_STUDIO_PROFILE || 'enterprise',
  paths: Object.freeze({
    definitions: 'app/Data/Definitions',
    models: 'app/Models',
    stories: 'database/stories',
  }),
  limits: Object.freeze({
    definitions: 10_000,
    stories: 10_000,
    factoryPreview: 1_000,
    seedRecords: 100_000,
    queryBenchmarkIterations: 100,
  }),
  manifest: Object.freeze({ path: 'storage/framework/data-studio/manifest.json', required: false }),
  safety: Object.freeze({
    allowProductionSeed: false,
    cliMutations: true,
    failOnMissingIndex: true,
    requireReason: true,
  }),
  storage: Object.freeze({
    seedJournals: 'storage/framework/data-studio/seeds',
    previews: 'storage/framework/data-studio/previews',
    snapshots: 'storage/framework/data-studio/snapshots',
  }),
  studio: Object.freeze({ host: '127.0.0.1', port: 0, readOnly: true, allowRemote: false }),
});

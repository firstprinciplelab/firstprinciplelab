'use strict';

export default Object.freeze({
  enabled: true,
  profile: 'enterprise',
  paths: Object.freeze({
    definitions: ['app/Data/Definitions', 'app/Data/Queries', 'app/Data/Projections', 'app/Data/Backfills', 'app/Factories', 'app/Seeds', 'app/Observers', 'database/backfills'],
    models: ['app/Models'],
    schemas: ['database/schemas'],
    migrations: ['database/migrations'],
    factories: ['app/Factories', 'database/factories'],
    seeds: ['app/Seeds', 'database/seeders'],
    observers: ['app/Observers'],
    stories: ['resources/data/stories'],
  }),
  manifest: Object.freeze({
    enabled: true,
    required: false,
    verifyOnBoot: false,
    path: 'storage/framework/data-studio/manifests/data-studio.json',
  }),
  safety: Object.freeze({
    strict: true,
    failOnSchemaDrift: false,
    failOnMissingIndex: false,
    failOnUnsafeRelation: false,
    allowProductionSeed: false,
    allowProductionExport: false,
    cliMutations: false,
    requireReason: true,
  }),
  studio: Object.freeze({ host: '127.0.0.1', port: 0, requireToken: true, readOnly: true, allowRemote: false }),
});

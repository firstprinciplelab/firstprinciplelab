'use strict';

export * from './support/index.js';
export * from './errors/DataStudioError.js';
export * from './contracts/DataDefinition.js';
export * from './contracts/DataVariableContract.js';
export * from './contracts/DataModelDefinition.js';
export * from './contracts/DataSchemaDefinition.js';
export * from './contracts/DataRelationDefinition.js';
export * from './contracts/DataFactoryDefinition.js';
export * from './contracts/DataSeedDefinition.js';
export * from './contracts/DataMigrationDefinition.js';
export * from './contracts/DataQueryDefinition.js';
export * from './contracts/DataProjectionDefinition.js';
export * from './contracts/DataObserverDefinition.js';
export * from './contracts/DataBackfillDefinition.js';
export * from './contracts/DataStoryDefinition.js';
export * from './registry/DataDefinitionRegistry.js';
export * from './registry/DataStoryLoader.js';
export * from './registry/ModelDiscovery.js';
export * from './analysis/DataDependencyGraph.js';
export * from './analysis/RelationGraphAnalyzer.js';
export * from './analysis/IndexCoverageAnalyzer.js';
export * from './analysis/ModelSchemaParityAnalyzer.js';
export * from './analysis/SchemaDriftAnalyzer.js';
export * from './analysis/QueryPlanAnalyzer.js';
export * from './analysis/SeedSafetyAnalyzer.js';
export * from './validation/DataLintReport.js';
export * from './validation/DataDefinitionValidator.js';
export * from './validation/ModelValidator.js';
export * from './validation/RelationValidator.js';
export * from './validation/SeedValidator.js';
export * from './compiler/SchemaContractCompiler.js';
export * from './compiler/IndexContractCompiler.js';
export * from './compiler/RelationContractCompiler.js';
export * from './compiler/FactoryContractCompiler.js';
export * from './compiler/ValidatorParityCompiler.js';
export * from './compiler/DataModelCompiler.js';
export * from './compiler/DataManifestCompiler.js';
export * from './manifest/DataManifestValidator.js';
export * from './manifest/DataManifestManager.js';
export * from './migrations/MigrationSafetyClassifier.js';
export * from './migrations/MigrationPlan.js';
export * from './migrations/MigrationPlanner.js';
export * from './migrations/BackfillCoordinator.js';
export * from './migrations/MigrationVerifier.js';
export * from './seeding/SeedSafetyPolicy.js';
export * from './seeding/SeedPlan.js';
export * from './seeding/SeedExecutionJournal.js';
export * from './seeding/SeedRunner.js';
export * from './factories/DataFactoryRegistry.js';
export * from './factories/FakerRawMongoBridge.js';
export * from './factories/FactoryPreviewManager.js';
export * from './cache/ModelCachePolicy.js';
export * from './cache/DataCacheManifest.js';
export * from './cache/DataCacheInspector.js';
export * from './cache/QueryCacheDiagnostics.js';
export * from './events/DataEventBridge.js';
export * from './events/ModelEventProjector.js';
export * from './events/OutboxDiagnostics.js';
export * from './models/ModelContractRegistry.js';
export * from './models/DataModelInspector.js';
export * from './models/ModelRuntimeDiagnostics.js';
export * from './queries/QueryPlanPolicy.js';
export * from './queries/QueryGuard.js';
export * from './queries/SlowQueryInspector.js';
export * from './queries/QueryBenchmarkRunner.js';
export * from './schemas/SchemaApplyGuard.js';
export * from './schemas/SchemaPlan.js';
export * from './schemas/CollectionInspector.js';
export * from './schemas/IndexInspector.js';
export * from './generation/DataPresetRegistry.js';
export * from './generation/DataTemplates.js';
export * from './generation/DataGenerator.js';
export * from './testing/DataScenario.js';
export * from './testing/DataScenarioRunner.js';
export * from './testing/DataSnapshotManager.js';
export * from './preview/DataStudioViewModel.js';
export * from './preview/DataStudioServer.js';
export * from './console/index.js';
export * from './DataStudioManager.js';

import { createDataStudio } from './DataStudioManager.js';
import { createDataStudioCommands } from './console/DataStudioCommands.js';
import { bindService, registerNamespace, resolveService, tagService } from './support/index.js';

function commandRegistered(app, name) {
  const registry = resolveService(app, ['console.registry','command.registry'], null);
  try { return Boolean(registry?.has?.(name) || registry?.resolve?.(name)); } catch { return false; }
}

export function installDataStudio(app, options = {}) {
  if (!app) return null;
  const existing = resolveService(app, ['data.studio','data.studio.manager'], null);
  if (existing) return existing;
  const manager = createDataStudio({ app, ...options });
  bindService(app, 'data.studio', manager);
  bindService(app, 'data.studio.manager', manager);
  bindService(app, 'data.studio.registry', manager.registry);
  bindService(app, 'data.studio.stories', manager.stories);
  bindService(app, 'data.studio.presets', manager.presets);
  bindService(app, 'data.studio.manifest', manager.manifest);
  bindService(app, 'data.studio.generator', manager.generator);
  bindService(app, 'data.studio.factories', manager.factories);
  bindService(app, 'data.studio.seed', manager.seedRunner);
  bindService(app, 'data.studio.migrations', manager.migrationPlanner);
  bindService(app, 'data.studio.cache', manager.cache);
  bindService(app, 'data.studio.outbox', manager.outbox);
  registerNamespace(app, 'db', { label: 'Data Studio', description: 'Application models, schemas, relations, factories, seeds, migrations, queries, cache, events, and diagnostics', order: 115 });
  registerNamespace(app, 'mongo', { label: 'RawMongo', description: 'RawMongo connections, schema tooling, migrations, runtime diagnostics, and low-level operations', order: 116 });
  for (const command of createDataStudioCommands({ manager })) {
    if (commandRegistered(app, command.name)) continue;
    const key = `command.data-studio.${command.name.replaceAll(':','.')}`;
    if (bindService(app, key, command)) tagService(app, key, 'console.command', 'db.command', 'data.studio.command');
  }
  if (typeof app.dataStudio !== 'function') {
    try { Object.defineProperty(app, 'dataStudio', { configurable: true, value: () => manager }); } catch {}
  }
  if (typeof app.dataManifest !== 'function') {
    try { Object.defineProperty(app, 'dataManifest', { configurable: true, value: () => manager.manifest }); } catch {}
  }
  return manager;
}

export default createDataStudio;

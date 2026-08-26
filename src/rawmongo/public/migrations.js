'use strict';
export { Schema, SchemaManager, Blueprint, normalizeIndexSpec } from '../migration/schema.js';
export { Migrator, MigrationLease } from '../migration/migrator.js';
export { SchemaManifest } from '../migration/schema-manifest.js';
export { DeploymentCompatibilityBarrier } from '../migration/deployment-barrier.js';
export { OnlineMigrationPhase, OnlineMigrationCoordinator } from '../migration/online-migration.js';
export { DurableBackfillJob } from '../migration/backfill-job.js';

export {
  GenerationCoordinator, NativeGenerationPlan, MigrationNameAllocator,
  formatMigrationTimestamp, migrationClassName, MigrationGenerator,
  inferMigrationTarget, renderMigrationSource, SchemaGenerator, renderSchemaSource,
} from '../generation/index.js';
export { SchemaLoader, RawMongoSchemaDefinition, SchemaSynchronizer, applyCollectionOptions } from '../schema/index.js';

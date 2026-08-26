'use strict';

/**
 * RawNode RawMongo
 * Zero-dependency MongoDB wire driver, fluent ORM, migrations, GridFS, and
 * enterprise runtime services. Existing v1 exports remain stable; everything
 * below the original surface is additive.
 */

import BSON from '#bson';
import * as Redis from '#redis';
import jwt from '#jwt';
import session from '#session';
import { MongoClient } from './driver/mongo_client.js';

const {
  ObjectId,
  Decimal128,
  Long,
  Timestamp,
  Double,
  Int32,
  MinKey,
  MaxKey,
  UUID,
  Binary,
} = BSON;

// ---------------------------------------------------------------------------
// Core driver
// ---------------------------------------------------------------------------
export { MongoClient } from './driver/mongo_client.js';
export { Db } from './driver/db.js';
export { Collection } from './driver/collection.js';
export { Admin } from './driver/admin.js';
export { AbstractCursor, FindCursor, AggregationCursor } from './driver/cursor.js';
export { ChangeStream } from './driver/change_stream.js';
export { ClientSession, TRANSACTION_STATES } from './driver/session.js';

// Wire, connection, URI, operation, and topology primitives.
export { WireProtocol, OP_MSG, OP_MSG_FLAGS, isIovec } from './core/protocol.js';
export { crc32c } from './core/crc32c.js';
export { ScramSHA256, ScramSHA1, MongoX509Auth, PlainAuth, AuthMechanismRegistry, defaultAuthMechanisms, createAuthMechanism, authenticateConnection, escapeScramUsername, normalizeAuthMechanism } from './core/auth.js';
export { Connection, ConnectionPool } from './core/pool.js';
export { MongoTlsPolicy, createMongoTlsPolicy } from './core/tls-policy.js';
export { Deadline, abortableSleep } from './core/deadline.js';
export {
  parseMongoUri,
  resolveMongoUri,
  MongoUri,
} from './core/uri.js';
export {
  createOperationContext,
  classifyCommand,
  commandName as operationCommandName,
} from './core/operation-context.js';
export { ServerSession, ServerSessionPool } from './core/session-pool.js';
export { OperationContext } from './operation/context.js';
export { DeliveryState, writeWasAttempted, withDelivery } from './operation/delivery.js';
export { OperationExecutor } from './operations/executor.js';
export { PostAcknowledgementCoordinator } from './operations/post-ack.js';
export { DestructiveIntent, assertDestructiveIntent, isEmptyMongoFilter } from './operations/destructive-intent.js';
export { OperationPhase, OperationExecutionRecord } from './core/operation-state.js';
export { CommandDescriptor, CommandDescriptorRegistry, registerBuiltInCommandDescriptors, defaultCommandDescriptors } from './core/command-descriptor.js';
export { ResourceReservation, ResourceBudget, RawMongoResourceBudgets } from './core/resource-budget.js';
export { BoundedDeque } from './core/bounded-deque.js';
export { WaitQueue } from './core/wait-queue.js';
export { StateMachine, RawMongoStateTransitionError } from './core/state-machine.js';
export { EXECUTION_OPTION_KEYS, pickExecutionOptions, stripExecutionOptions } from './operations/options.js';
export { kOperationMetadata, attachOperationMetadata, getOperationMetadata } from './operations/metadata.js';
export {
  normalizeBulkOperations,
  planBulkWrite,
  createBulkWriteResult,
  executeBulkPlan,
  finalizeBulkWriteResult,
  assertReplacementDocument,
} from './operations/bulk.js';
export {
  isAcknowledgedWrite,
  attachRawWriteResult,
  assertWriteResult,
  normalizeWriteResult,
  normalizeInsertOneResult,
  normalizeInsertManyResult,
  normalizeUpdateResult,
  normalizeDeleteResult,
} from './results/write_result.js';
export * from './topology/index.js';
export {
  RetryBudget,
  sleep as retrySleep,
  isRetryableMongoError,
  shouldRetryCommand,
} from './retry.js';

// ---------------------------------------------------------------------------
// Fluent ORM and enterprise persistence patterns
// ---------------------------------------------------------------------------
export { Model } from './orm/model.js';
export { Mongo } from './orm/mongo.js';
export { QueryBuilder } from './orm/builder.js';
export { ModelDefinition, compileModelDefinition } from './orm/model-definition.js';
export { ModelIdentityPlanner, buildModelIdentityFilter } from './orm/identity-planner.js';
export { QueryAst, QuerySpecification, defineSpecification } from './orm/query-ast.js';
export { RawMongoManager } from './orm/connection-manager.js';
export { FieldProtector } from './orm/field-protection.js';
export { WritePlan, writePlan } from './orm/write-plan.js';
export { RelationBatchRegistry, getRelationBatchRegistry, relationBatchSignature } from './orm/relation-batch.js';
export { RawMongoTypeGenerator, generateRawMongoTypes } from './orm/type-generator.js';
export { Validator } from './orm/validator.js';
export { MongoRepository, TenantMongoRepository } from './orm/repository.js';
export { ModelFactory, Factory, FactoryRegistry } from './orm/factory.js';
export { QueryCacheCoordinator, createQueryCache } from './orm/cache.js';
export {
  RawMongoAuditChain,
  RawMongoAuditLedger,
  RawMongoAuditVerificationError,
  RawMongoAuditChainConflictError,
  RAWMONGO_AUDIT_GENESIS_HASH,
} from './orm/audit-chain.js';
export {
  RawNodeValidatorAdapter,
  createRawNodeValidatorAdapter,
  normalizeValidationStrategyResult,
} from './orm/validation-strategy.js';
export {
  Relation,
  RelationDefinition,
  relations,
  defineRelation,
  getRelationDefinition,
  createRelation,
  loadRelations,
  assignRelation,
} from './orm/relations.js';
export {
  TenantManager,
  TenantContext,
  runTenantContext,
  getTenantId,
  assertTenantDocument,
  TENANT_BYPASS_CAPABILITY,
} from './orm/tenancy.js';
export {
  UnitOfWork,
  DomainEvent,
  AuditTrail,
  OutboxDispatcher,
  createUnitOfWork,
  currentUnitOfWork,
} from './orm/unit-of-work.js';

// ---------------------------------------------------------------------------
// Migrations, schema management, and GridFS
// ---------------------------------------------------------------------------
export { Schema, SchemaManager, Blueprint, normalizeIndexSpec } from './migration/schema.js';
export { Migrator, MigrationLease } from './migration/migrator.js';
export { SchemaManifest } from './migration/schema-manifest.js';
export { DeploymentCompatibilityBarrier } from './migration/deployment-barrier.js';
export { OnlineMigrationPhase, OnlineMigrationCoordinator } from './migration/online-migration.js';
export { DurableBackfillJob } from './migration/backfill-job.js';
export { GridFSBucket } from './gridfs/bucket.js';

// ---------------------------------------------------------------------------
// Bounded extension registries
// ---------------------------------------------------------------------------
export {
  ExtensionRegistry,
  RawMongoExtensions,
  createRawMongoExtensions,
  RAWMONGO_EXTENSION_LIMITS,
} from './extensions/registry.js';

// ---------------------------------------------------------------------------
// RawNode integrations retained from v1
// ---------------------------------------------------------------------------
export { RawNodeCache } from '#cache';
export { Redis };
export { jwt };
export { authenticate } from '#jwt';
export { session };
export {
  SessionManager,
  MemoryStore,
  NativeStore,
  MongoStore,
  MongoStore as SessionStore,
} from '#session';

// BSON types retained as direct named exports.
export {
  ObjectId,
  Decimal128,
  Long,
  Timestamp,
  Double,
  Int32,
  MinKey,
  MaxKey,
  UUID,
  Binary,
};

// ---------------------------------------------------------------------------
// Configuration, context, observability, diagnostics, and compatibility
// ---------------------------------------------------------------------------
export * from './errors.js';
export { RAWMONGO_PROFILES, normalizeRawMongoOptions, rawMongoProfile } from './config/profiles.js';
export { MongoContext, runMongoContext, getMongoContext, setMongoContextValue } from './context.js';
export { RawMongoMetrics } from './observability/metrics.js';
export { RawMongoTracer, RawMongoSpan, RawMongoSpanStatus } from './observability/tracing.js';
export { RawMongoFlightRecorder } from './observability/flight-recorder.js';
export { rawMongoHealth } from './observability/health.js';
export { RawMongoDoctorCommand } from './cli/doctor.js';
export {
  RawMongoCommand,
  RawMongoHealthCommand,
  RawMongoAuditVerifyCommand,
  RawMongoOutboxStatusCommand,
  RawMongoConnectionsCommand,
  RawMongoMetricsCommand,
  RawMongoFlightCommand,
  RawMongoTracesCommand,
  RawMongoResourcesCommand,
  RawMongoDescriptorsCommand,
  RawMongoTypesCommand,
  RawMongoMakeMigrationCommand,
  RawMongoMakeSchemaCommand,
  RawMongoMigrateCommand,
  RawMongoRollbackCommand,
  RawMongoRefreshCommand,
  RawMongoMigrationStatusCommand,
  RawMongoMigrationValidateCommand,
  RawMongoSchemaListCommand,
  RawMongoSchemaValidateCommand,
  RawMongoSchemaInspectCommand,
  RawMongoSchemaPlanCommand,
  RawMongoSchemaSyncCommand,
  RawMongoConsoleServiceProvider,
  createRawMongoCommands,
} from './cli/commands.js';
export {
  GenerationCoordinator,
  NativeGenerationPlan,
  MigrationNameAllocator,
  formatMigrationTimestamp,
  migrationClassName,
  MigrationGenerator,
  inferMigrationTarget,
  renderMigrationSource,
  SchemaGenerator,
  renderSchemaSource,
} from './generation/index.js';
export {
  SchemaLoader,
  RawMongoSchemaDefinition,
  SchemaSynchronizer,
  applyCollectionOptions,
} from './schema/index.js';
export {
  redactUri,
  redactCommand,
  redactObject,
  commandName as redactedCommandName,
} from './utils/redact.js';
export { canonicalize, canonicalHash } from './utils/canonical.js';
export { deepClone, deepEqual, getPath, setPath, deletePath, changedPaths } from './utils/document.js';
export { parseDurationMs, parseDurationSeconds, nowMs } from './utils/duration.js';
export { captureRawMongoSurface, compareRawMongoSurface } from './compat/manifest.js';
export { MemoryMongoClient, MemoryDb, MemoryCollection, MemoryCursor, ScriptedConnection, FakeClock, matchesFilter, applyUpdate } from './testing/index.js';
export { RawMongoServiceProvider } from './integrations/RawMongoServiceProvider.js';

export default MongoClient;

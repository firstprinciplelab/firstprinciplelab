'use strict';

// RawMongo enterprise execution, safety, ORM, deployment, and control-plane surface.
export { OperationPhase, OperationExecutionRecord } from '../core/operation-state.js';
export { CommandDescriptor, CommandDescriptorRegistry, registerBuiltInCommandDescriptors, defaultCommandDescriptors } from '../core/command-descriptor.js';
export { ResourceReservation, ResourceBudget, RawMongoResourceBudgets } from '../core/resource-budget.js';
export { BoundedDeque } from '../core/bounded-deque.js';
export { WaitQueue } from '../core/wait-queue.js';
export { StateMachine, RawMongoStateTransitionError } from '../core/state-machine.js';
export { PostAcknowledgementCoordinator } from '../operations/post-ack.js';
export { DestructiveIntent, assertDestructiveIntent, isEmptyMongoFilter } from '../operations/destructive-intent.js';
export { ModelDefinition, compileModelDefinition } from '../orm/model-definition.js';
export { ModelIdentityPlanner, buildModelIdentityFilter } from '../orm/identity-planner.js';
export { QueryAst, QuerySpecification, defineSpecification } from '../orm/query-ast.js';
export { RawMongoManager } from '../orm/connection-manager.js';
export { FieldProtector } from '../orm/field-protection.js';
export { WritePlan, writePlan } from '../orm/write-plan.js';
export { RelationBatchRegistry, getRelationBatchRegistry, relationBatchSignature } from '../orm/relation-batch.js';
export { RawMongoTypeGenerator, generateRawMongoTypes } from '../orm/type-generator.js';
export { RawMongoAuditChain, RawMongoAuditLedger, RawMongoAuditVerificationError, RawMongoAuditChainConflictError, RAWMONGO_AUDIT_GENESIS_HASH } from '../orm/audit-chain.js';
export { SchemaManifest } from '../migration/schema-manifest.js';
export { DeploymentCompatibilityBarrier } from '../migration/deployment-barrier.js';
export { OnlineMigrationPhase, OnlineMigrationCoordinator } from '../migration/online-migration.js';
export { DurableBackfillJob } from '../migration/backfill-job.js';
export { RawMongoTracer, RawMongoSpan, RawMongoSpanStatus } from '../observability/tracing.js';
export { RawMongoFlightRecorder } from '../observability/flight-recorder.js';

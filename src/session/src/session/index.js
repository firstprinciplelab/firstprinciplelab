'use strict';

// src/session/index.js — canonical RawNode Session public surface.

import { createSessionMiddleware } from './middleware.js';

export default createSessionMiddleware;
export { createSessionMiddleware, createReadOnlySessionMiddleware, createSessionMiddleware as session } from './middleware.js';
export { SessionManager } from './manager.js';
export { SessionFacade, Session } from './facade.js';
export {
  SessionContextStorage,
  sessionContext,
  runWithSessionContext,
  currentSession,
  requireSession,
  currentSessionContext,
} from './context.js';
export { SessionServiceProvider, SESSION_PROVIDER_BINDINGS } from './integrations/SessionServiceProvider.js';
export { MemoryStore } from './store.js';
export { NativeStore, NativeStore as Store } from './store-native.js';
export { RedisStore } from './store-redis.js';
export { MongoStore } from './store-mongo.js';
export { EncryptedStore } from './store-encrypted.js';
export { SessionStoreManager } from './store-manager.js';
export { SessionInvalidationBus } from './invalidation.js';
export { RedisStreamInvalidationTransport } from './invalidation-durable.js';
export { MemorySessionRegistry } from './registry.js';
export { RedisSessionRegistry } from './registry-redis.js';
export { MongoSessionRegistry } from './registry-mongo.js';
export { SessionSerializer, createSessionSerializer, safeClone } from './serializer.js';
export { SessionMetrics } from './metrics.js';
export { SessionHealth } from './health.js';
export { SessionDiagnostics } from './diagnostics.js';
export { SessionFlightRecorder } from './flight-recorder.js';
export { SessionCommitCoordinator } from './commit-coordinator.js';
export { SessionCommitQueue } from './commit-queue.js';
export { SessionConfiguration } from './configuration.js';
export { KeyedMutex } from './keyed-mutex.js';
export { KeyedAsyncLock } from './lock.js';
export {
  MemoryRevocationEpochStore,
  RedisRevocationEpochStore,
  MongoRevocationEpochStore,
  SessionRevocationService,
} from './revocation.js';
export { createCsrfMiddleware, createCsrfMiddleware as csrf } from './csrf.js';
export { SessionDoctorCommand } from './doctor.js';
export {
  SessionStatsCommand,
  SessionStoreProbeCommand,
  SessionPruneCommand,
  SessionRevokeCommand,
  SessionKeysCheckCommand,
  SessionBenchmarkCommand,
  SESSION_COMMANDS,
} from './commands.js';

export * from './configuration.js';
export * from './cookie.js';
export * from './cookie-resolver.js';
export * from './crypto.js';
export * from './tracker.js';
export * from './errors.js';
export * from './store-capabilities.js';
export {
  SESSION_RECORD_FORMAT_VERSION,
  SESSION_RECORD_MARKER,
  SessionStoreError,
  isSessionRecord,
  makeSessionRecord,
  normalizeRecord,
  extractLegacyInternal,
  assertSessionStore,
  storeHealth,
  conflictResult,
  throwConflict,
} from './store-contract.js';
export * from './registry.js';
export * from './registry-redis.js';
export * from './registry-mongo.js';
export * from './revocation.js';
export * from './metrics.js';
export * from './csrf.js';
export * from './invalidation.js';
export * from './invalidation-durable.js';
export * from './commit-coordinator.js';
export * from './commit-queue.js';
export * from './health.js';
export * from './diagnostics.js';
export * from './flight-recorder.js';
export * from './prometheus.js';
export * from './commands.js';

export * from './testing/index.js';

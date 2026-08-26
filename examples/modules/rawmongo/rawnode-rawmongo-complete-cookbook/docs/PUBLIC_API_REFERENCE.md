# Verified RawMongo and RawBSON Public API Reference

This reference is generated from successful runtime imports and reflection. It records availability, not a promise that every low-level method is appropriate for ordinary application code. Prefer the public layer described in the handbook.

## RawMongo public entrypoints

### `index.js`
Verified exports: **303**

<details><summary>Exact export names</summary>

```text
AbstractCursor
Admin
AggregationCursor
AuditTrail
AuthMechanismRegistry
Binary
Blueprint
BoundedDeque
ChangeStream
ClientSession
Collection
CommandDescriptor
CommandDescriptorRegistry
Connection
ConnectionPool
DELIVERY_STATES
Db
Deadline
Decimal128
DeliveryState
DeploymentCompatibilityBarrier
DestructiveIntent
DomainEvent
Double
DurableBackfillJob
EXECUTION_OPTION_KEYS
ExtensionRegistry
Factory
FactoryRegistry
FakeClock
FieldProtector
FindCursor
GenerationCoordinator
GridFSBucket
Int32
Long
MaxKey
MemoryCollection
MemoryCursor
MemoryDb
MemoryMongoClient
MemoryStore
MigrationGenerator
MigrationLease
MigrationNameAllocator
Migrator
MinKey
Model
ModelDefinition
ModelFactory
ModelIdentityPlanner
Mongo
MongoClient
MongoContext
MongoRepository
MongoStore
MongoTlsPolicy
MongoUri
MongoX509Auth
NativeGenerationPlan
NativeStore
OP_MSG
OP_MSG_FLAGS
ObjectId
OnlineMigrationCoordinator
OnlineMigrationPhase
OperationContext
OperationExecutionRecord
OperationExecutor
OperationPhase
OutboxDispatcher
PlainAuth
PostAcknowledgementCoordinator
QueryAst
QueryBuilder
QueryCacheCoordinator
QuerySpecification
RAWMONGO_AUDIT_GENESIS_HASH
RAWMONGO_EXTENSION_LIMITS
RAWMONGO_PROFILES
RawMongoAbortError
RawMongoAuditChain
RawMongoAuditChainConflictError
RawMongoAuditLedger
RawMongoAuditVerificationError
RawMongoAuditVerifyCommand
RawMongoAuthenticationError
RawMongoBackpressureError
RawMongoCacheInvalidationError
RawMongoChangeStreamError
RawMongoCommand
RawMongoCommandError
RawMongoConcurrencyError
RawMongoConfigurationError
RawMongoConnectionError
RawMongoConnectionsCommand
RawMongoConsoleServiceProvider
RawMongoCursorError
RawMongoDescriptorsCommand
RawMongoDoctorCommand
RawMongoDuplicateKeyError
RawMongoError
RawMongoExtensions
RawMongoFlightCommand
RawMongoFlightRecorder
RawMongoHealthCommand
RawMongoIdentityConflictError
RawMongoMakeMigrationCommand
RawMongoMakeSchemaCommand
RawMongoManager
RawMongoMetrics
RawMongoMetricsCommand
RawMongoMigrateCommand
RawMongoMigrationError
RawMongoMigrationStatusCommand
RawMongoMigrationValidateCommand
RawMongoNetworkError
RawMongoObserverError
RawMongoOutboxStatusCommand
RawMongoOutcomeUnknownError
RawMongoPoolClosedError
RawMongoPoolTimeoutError
RawMongoPostCommitAggregateError
RawMongoPostCommitError
RawMongoPostDeliveryError
RawMongoProtocolError
RawMongoQueryPlanError
RawMongoRefreshCommand
RawMongoResourceBudgets
RawMongoResourcesCommand
RawMongoResultCodecError
RawMongoRollbackCommand
RawMongoSchemaDefinition
RawMongoSchemaInspectCommand
RawMongoSchemaListCommand
RawMongoSchemaPlanCommand
RawMongoSchemaSyncCommand
RawMongoSchemaValidateCommand
RawMongoServerSelectionError
RawMongoServiceProvider
RawMongoSpan
RawMongoSpanStatus
RawMongoStateTransitionError
RawMongoTimeoutError
RawMongoTracer
RawMongoTracesCommand
RawMongoTransactionError
RawMongoTypeGenerator
RawMongoTypesCommand
RawMongoValidationError
RawMongoWriteError
RawMongoWritePlanError
RawNodeCache
RawNodeValidatorAdapter
Redis
Relation
RelationBatchRegistry
RelationDefinition
ResourceBudget
ResourceReservation
RetryBudget
Schema
SchemaGenerator
SchemaLoader
SchemaManager
SchemaManifest
SchemaSynchronizer
ScramSHA1
ScramSHA256
ScriptedConnection
Server
ServerDescription
ServerSession
ServerSessionPool
SessionManager
SessionStore
SingleTopologyAdapter
StateMachine
TENANT_BYPASS_CAPABILITY
TRANSACTION_STATES
TenantContext
TenantManager
TenantMongoRepository
Timestamp
Topology
TopologyDescription
UUID
UnitOfWork
Validator
WaitQueue
WireProtocol
WritePlan
abortableSleep
applyCollectionOptions
applyUpdate
assertDestructiveIntent
assertReplacementDocument
assertTenantDocument
assertWriteResult
assignRelation
attachOperationMetadata
attachRawWriteResult
authenticate
authenticateConnection
buildModelIdentityFilter
canonicalHash
canonicalize
captureRawMongoSurface
changedPaths
chooseServer
classifyCommand
commandResultError
compareElectionIds
compareRawMongoSurface
compileModelDefinition
crc32c
createAuthMechanism
createBulkWriteResult
createMongoTlsPolicy
createOperationContext
createQueryCache
createRawMongoCommands
createRawMongoExtensions
createRawNodeValidatorAdapter
createRelation
createUnitOfWork
currentUnitOfWork
deepClone
deepEqual
default
defaultAuthMechanisms
defaultCommandDescriptors
defineRelation
defineSpecification
deletePath
escapeScramUsername
executeBulkPlan
finalizeBulkWriteResult
formatMigrationTimestamp
generateRawMongoTypes
getMongoContext
getOperationMetadata
getPath
getRelationBatchRegistry
getRelationDefinition
getTenantId
inferMigrationTarget
inferTopologyType
isAcknowledgedWrite
isDuplicateKeyError
isEmptyMongoFilter
isIovec
isRetryableMongoError
jwt
kOperationMetadata
loadRelations
matchesFilter
migrationClassName
mongoErrorLabels
normalizeAuthMechanism
normalizeBulkOperations
normalizeDeleteResult
normalizeIndexSpec
normalizeInsertManyResult
normalizeInsertOneResult
normalizeMongoError
normalizeRawMongoOptions
normalizeReadPreference
normalizeUpdateResult
normalizeValidationStrategyResult
normalizeWriteResult
nowMs
operationCommandName
parseDurationMs
parseDurationSeconds
parseMongoUri
pickExecutionOptions
planBulkWrite
rawMongoHealth
rawMongoProfile
redactCommand
redactObject
redactUri
redactedCommandName
registerBuiltInCommandDescriptors
relationBatchSignature
relations
renderMigrationSource
renderSchemaSource
resolveMongoUri
retrySleep
runMongoContext
runTenantContext
selectServerDescriptions
serverTypeFromHello
session
setMongoContextValue
setPath
shouldRetryCommand
stripExecutionOptions
withDelivery
writePlan
writeWasAttempted
```
</details>

### `public/compat.js`
Verified exports: **2**

<details><summary>Exact export names</summary>

```text
captureRawMongoSurface
compareRawMongoSurface
```
</details>

### `public/config.js`
Verified exports: **3**

<details><summary>Exact export names</summary>

```text
RAWMONGO_PROFILES
normalizeRawMongoOptions
rawMongoProfile
```
</details>

### `public/console.js`
Verified exports: **26**

<details><summary>Exact export names</summary>

```text
RawMongoAuditVerifyCommand
RawMongoCommand
RawMongoConnectionsCommand
RawMongoConsoleServiceProvider
RawMongoDescriptorsCommand
RawMongoDoctorCommand
RawMongoFlightCommand
RawMongoHealthCommand
RawMongoMakeMigrationCommand
RawMongoMakeSchemaCommand
RawMongoMetricsCommand
RawMongoMigrateCommand
RawMongoMigrationStatusCommand
RawMongoMigrationValidateCommand
RawMongoOutboxStatusCommand
RawMongoRefreshCommand
RawMongoResourcesCommand
RawMongoRollbackCommand
RawMongoSchemaInspectCommand
RawMongoSchemaListCommand
RawMongoSchemaPlanCommand
RawMongoSchemaSyncCommand
RawMongoSchemaValidateCommand
RawMongoTracesCommand
RawMongoTypesCommand
createRawMongoCommands
```
</details>

### `public/core.js`
Verified exports: **112**

<details><summary>Exact export names</summary>

```text
AbstractCursor
Admin
AggregationCursor
AuthMechanismRegistry
BoundedDeque
ChangeStream
ClientSession
Collection
CommandDescriptor
CommandDescriptorRegistry
Connection
ConnectionPool
DELIVERY_STATES
Db
Deadline
DeliveryState
DestructiveIntent
ExtensionRegistry
FindCursor
MongoClient
MongoTlsPolicy
MongoUri
MongoX509Auth
OP_MSG
OP_MSG_FLAGS
OperationContext
OperationExecutionRecord
OperationExecutor
OperationPhase
PlainAuth
PostAcknowledgementCoordinator
RAWMONGO_EXTENSION_LIMITS
RawMongoAbortError
RawMongoAuthenticationError
RawMongoBackpressureError
RawMongoCacheInvalidationError
RawMongoChangeStreamError
RawMongoCommandError
RawMongoConcurrencyError
RawMongoConfigurationError
RawMongoConnectionError
RawMongoCursorError
RawMongoDuplicateKeyError
RawMongoError
RawMongoExtensions
RawMongoIdentityConflictError
RawMongoMigrationError
RawMongoNetworkError
RawMongoObserverError
RawMongoOutcomeUnknownError
RawMongoPoolClosedError
RawMongoPoolTimeoutError
RawMongoPostCommitAggregateError
RawMongoPostCommitError
RawMongoPostDeliveryError
RawMongoProtocolError
RawMongoQueryPlanError
RawMongoResourceBudgets
RawMongoResultCodecError
RawMongoServerSelectionError
RawMongoStateTransitionError
RawMongoTimeoutError
RawMongoTransactionError
RawMongoValidationError
RawMongoWriteError
RawMongoWritePlanError
ResourceBudget
ResourceReservation
ScramSHA1
ScramSHA256
Server
ServerDescription
ServerSession
ServerSessionPool
SingleTopologyAdapter
StateMachine
TRANSACTION_STATES
Topology
TopologyDescription
WaitQueue
WireProtocol
abortableSleep
assertDestructiveIntent
authenticateConnection
chooseServer
classifyCommand
commandName
commandResultError
compareElectionIds
crc32c
createAuthMechanism
createMongoTlsPolicy
createOperationContext
createRawMongoExtensions
defaultAuthMechanisms
defaultCommandDescriptors
escapeScramUsername
inferTopologyType
isDuplicateKeyError
isEmptyMongoFilter
isIovec
mongoErrorLabels
normalizeAuthMechanism
normalizeMongoError
normalizeReadPreference
parseMongoUri
registerBuiltInCommandDescriptors
resolveMongoUri
selectServerDescriptions
serverTypeFromHello
withDelivery
writeWasAttempted
```
</details>

### `public/driver.js`
Verified exports: **19**

<details><summary>Exact export names</summary>

```text
AbstractCursor
Admin
AggregationCursor
ChangeStream
ClientSession
Collection
Db
FindCursor
GridFSBucket
MongoClient
TRANSACTION_STATES
assertWriteResult
attachRawWriteResult
isAcknowledgedWrite
normalizeDeleteResult
normalizeInsertManyResult
normalizeInsertOneResult
normalizeUpdateResult
normalizeWriteResult
```
</details>

### `public/enterprise.js`
Verified exports: **47**

<details><summary>Exact export names</summary>

```text
BoundedDeque
CommandDescriptor
CommandDescriptorRegistry
DeploymentCompatibilityBarrier
DestructiveIntent
DurableBackfillJob
FieldProtector
ModelDefinition
ModelIdentityPlanner
OnlineMigrationCoordinator
OnlineMigrationPhase
OperationExecutionRecord
OperationPhase
PostAcknowledgementCoordinator
QueryAst
QuerySpecification
RAWMONGO_AUDIT_GENESIS_HASH
RawMongoAuditChain
RawMongoAuditChainConflictError
RawMongoAuditLedger
RawMongoAuditVerificationError
RawMongoFlightRecorder
RawMongoManager
RawMongoResourceBudgets
RawMongoSpan
RawMongoSpanStatus
RawMongoStateTransitionError
RawMongoTracer
RawMongoTypeGenerator
RelationBatchRegistry
ResourceBudget
ResourceReservation
SchemaManifest
StateMachine
WaitQueue
WritePlan
assertDestructiveIntent
buildModelIdentityFilter
compileModelDefinition
defaultCommandDescriptors
defineSpecification
generateRawMongoTypes
getRelationBatchRegistry
isEmptyMongoFilter
registerBuiltInCommandDescriptors
relationBatchSignature
writePlan
```
</details>

### `public/extensions.js`
Verified exports: **7**

<details><summary>Exact export names</summary>

```text
ExtensionRegistry
RAWMONGO_EXTENSION_LIMITS
RawMongoExtensions
RawNodeValidatorAdapter
createRawMongoExtensions
createRawNodeValidatorAdapter
normalizeValidationStrategyResult
```
</details>

### `public/gridfs.js`
Verified exports: **1**

<details><summary>Exact export names</summary>

```text
GridFSBucket
```
</details>

### `public/integrations.js`
Verified exports: **2**

<details><summary>Exact export names</summary>

```text
RawMongoConsoleServiceProvider
RawMongoServiceProvider
```
</details>

### `public/migrations.js`
Verified exports: **25**

<details><summary>Exact export names</summary>

```text
Blueprint
DeploymentCompatibilityBarrier
DurableBackfillJob
GenerationCoordinator
MigrationGenerator
MigrationLease
MigrationNameAllocator
Migrator
NativeGenerationPlan
OnlineMigrationCoordinator
OnlineMigrationPhase
RawMongoSchemaDefinition
Schema
SchemaGenerator
SchemaLoader
SchemaManager
SchemaManifest
SchemaSynchronizer
applyCollectionOptions
formatMigrationTimestamp
inferMigrationTarget
migrationClassName
normalizeIndexSpec
renderMigrationSource
renderSchemaSource
```
</details>

### `public/observability.js`
Verified exports: **25**

<details><summary>Exact export names</summary>

```text
RawMongoCommand
RawMongoConsoleServiceProvider
RawMongoDoctorCommand
RawMongoFlightRecorder
RawMongoMakeMigrationCommand
RawMongoMakeSchemaCommand
RawMongoMetrics
RawMongoMigrateCommand
RawMongoMigrationStatusCommand
RawMongoMigrationValidateCommand
RawMongoRefreshCommand
RawMongoRollbackCommand
RawMongoSchemaInspectCommand
RawMongoSchemaListCommand
RawMongoSchemaPlanCommand
RawMongoSchemaSyncCommand
RawMongoSchemaValidateCommand
RawMongoSpan
RawMongoSpanStatus
RawMongoTracer
createRawMongoCommands
rawMongoHealth
redactCommand
redactObject
redactUri
```
</details>

### `public/orm.js`
Verified exports: **59**

<details><summary>Exact export names</summary>

```text
AuditTrail
DomainEvent
Factory
FactoryRegistry
FieldProtector
Model
ModelDefinition
ModelFactory
ModelIdentityPlanner
Mongo
MongoRepository
OutboxDispatcher
OutboxLeaseLostError
QueryAst
QueryBuilder
QueryCacheCoordinator
QuerySpecification
RAWMONGO_AUDIT_GENESIS_HASH
RawMongoAuditChain
RawMongoAuditChainConflictError
RawMongoAuditLedger
RawMongoAuditVerificationError
RawMongoManager
RawMongoTypeGenerator
RawNodeValidatorAdapter
Relation
RelationBatchRegistry
RelationDefinition
TENANT_BYPASS_CAPABILITY
TenantContext
TenantManager
TenantMongoRepository
UnitOfWork
UnitOfWorkCapacityError
Validator
WritePlan
assertTenantDocument
assignRelation
buildModelIdentityFilter
compileModelDefinition
createQueryCache
createRawNodeValidatorAdapter
createRelation
createUnitOfWork
currentUnitOfWork
defineRelation
defineSpecification
generateRawMongoTypes
getRelationBatchRegistry
getRelationDefinition
getTenantId
loadRelations
normalizeDefinition
normalizeValidationStrategyResult
relationBatchSignature
relationDefinitions
relations
runTenantContext
writePlan
```
</details>

### `public/testing.js`
Verified exports: **8**

<details><summary>Exact export names</summary>

```text
FakeClock
MemoryCollection
MemoryCursor
MemoryDb
MemoryMongoClient
ScriptedConnection
applyUpdate
matchesFilter
```
</details>

### `studio/index.js`
Import failed: `Cannot find module '/mnt/data/rawmongo_handbook_work/config/data-studio.js' imported from /mnt/data/rawmongo_handbook_work/source/rawmongo/studio/DataStudioManager.js`

## RawMongo reflected classes

### `MongoClient`
Runtime type: `function`

**Static:** `connect`

**Prototype:** `_attachRuntimeOptions`, `_executeCommandOnce`, `_forwardTopologyEvents`, `_installMetricsHooks`, `_notifyTopologyObservers`, `_runCommandMiddleware`, `applyResultCodecs`, `capabilities`, `close`, `connect`, `connected`, `createManager`, `db`, `diagnostics`, `executeCommand`, `exportPrometheus`, `flight`, `freezeCommandMiddleware`, `freezeExtensions`, `health`, `metrics`, `model`, `profile`, `redactUri`, `registerCommandDescriptor`, `registerExtension`, `removeCommandMiddleware`, `rotateCredentials`, `rotateTlsContext`, `runWithContext`, `setQueryCache`, `startSession`, `startup`, `topology`, `traces`, `useCacheStrategy`, `useCommandMiddleware`, `watch`, `withSession`, `withTransaction`

### `Db`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `addUser`, `admin`, `aggregate`, `authenticate`, `collection`, `collections`, `command`, `commandHelp`, `createCollection`, `createIndex`, `createIndexes`, `createView`, `dropCollection`, `dropDatabase`, `dropIndex`, `dropIndexes`, `executeDbAdminCommand`, `getCollection`, `getCollectionInfos`, `getCollectionNames`, `getLogComponents`, `getMongo`, `getName`, `getProfilingStatus`, `getSiblingDB`, `indexInformation`, `listCommands`, `listIndexes`, `logout`, `printShardingStatus`, `removeUser`, `renameCollection`, `runCommand`, `setLogLevel`, `setProfilingLevel`, `stats`, `watch`

### `Collection`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_delete`, `_executionOptions`, `_operationOptions`, `_readOptions`, `_update`, `_writeOptions`, `aggregate`, `analyzeShardKey`, `bulkWrite`, `bulkWriteDetailed`, `chunk`, `client`, `configureQueryAnalyzer`, `count`, `countDocuments`, `createIndex`, `createIndexes`, `createSearchIndex`, `createSearchIndexes`, `dataSize`, `dbName`, `deleteMany`, `deleteOne`, `distinct`, `drop`, `dropIndex`, `dropIndexes`, `dropSearchIndex`, `estimatedDocumentCount`, `execute`, `exists`, `explain`, `find`, `findAllBy`, `findAndModify`, `findBy`, `findByEmail`, `findById`, `findByUsername`, `findOne`, `findOneAndDelete`, `findOneAndReplace`, `findOneAndUpdate`, `getIndexes`, `getShardDistribution`, `getShardVersion`, `hideIndex`, `indexInformation`, `initializeOrderedBulkOp`, `initializeUnorderedBulkOp`, `insertMany`, `insertOne`, `isCapped`, `latencyStats`, `latest`, `listIndexes`, `listSearchIndexes`, `mapReduce`, `mutate`, `oldest`, `pluck`, `query`, `random`, `reIndex`, `remove`, `rename`, `renameCollection`, `replaceOne`, `stats`, `storageSize`, `table`, `totalIndexSize`, `totalSize`, `unhideIndex`, `updateMany`, `updateOne`, `updateSearchIndex`, `upsert`, `validate`, `watch`, `write`

### `Admin`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `buildInfo`, `command`, `listDatabases`, `ping`, `replSetGetStatus`, `serverStatus`, `validateCollection`

### `AbstractCursor`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_assertBatchBudget`, `_clearIdle`, `_closeUnlocked`, `_coalesceIovec`, `_documentBytes`, `_getMore`, `_getMoreUnlocked`, `_hasNextUnlocked`, `_initialize`, `_initializeUnlocked`, `_markClosed`, `_nextUnlocked`, `_schedulePrefetch`, `_serialize`, `_throwPrefetchError`, `_touchIdle`, `_tryNextUnlocked`, `abort`, `batch`, `batchSize`, `close`, `closeOnFinish`, `closed`, `collation`, `comment`, `currentBatch`, `forEach`, `getResumeToken`, `hasNext`, `hint`, `isClosed`, `isClosedState`, `isExhausted`, `itcount`, `map`, `maxAwaitTimeMS`, `maxTimeMS`, `next`, `objsLeftInBatch`, `queuedOperations`, `readConcern`, `readPref`, `readable`, `rewind`, `snapshot`, `state`, `stream`, `take`, `timeout`, `toArray`, `toArraySafe`, `tryNext`

### `FindCursor`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_buildFindCommand`, `allowDiskUse`, `clone`, `count`, `limit`, `max`, `min`, `project`, `returnKey`, `showRecordId`, `size`, `skip`, `sort`, `tailable`

### `AggregationCursor`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_buildAggCommand`, `allowDiskUse`, `clone`

### `ChangeStream`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_captureToken`, `_changeStreamStage`, `_client`, `_cursorOptions`, `_defaultCheckpointKey`, `_emitClient`, `_enqueueConsume`, `_hasNextInternal`, `_initCursor`, `_loadCheckpoint`, `_nextInternal`, `_resume`, `_resumeOrReport`, `_setResumeToken`, `_streamEvents`, `clearCheckpoint`, `close`, `closed`, `getResumeToken`, `hasNext`, `lastError`, `next`, `tryNext`

### `ClientSession`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_abortTransaction`, `_commitTransaction`, `_completePostCommit`, `_endSession`, `_finalizeCommitted`, `_postCommitPolicy`, `_runCallbacks`, `abortTransaction`, `advanceClusterTime`, `advanceOperationTime`, `afterCommit`, `afterRollback`, `assertUsable`, `commitTransaction`, `endSession`, `markTransactionInProgress`, `markTransactionStarting`, `nextTransactionNumber`, `pin`, `snapshot`, `startTransaction`, `transactionNumber`, `unpin`, `withTransaction`

### `GridFSBucket`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_emit`, `cleanupIncomplete`, `delete`, `drop`, `ensureIndexes`, `find`, `findOrphanedChunks`, `inspect`, `openDownloadStream`, `openDownloadStreamByName`, `openUploadStream`, `openUploadStreamWithId`, `rename`, `repair`, `verify`

### `Connection`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_admitWrite`, `_assertReadable`, `_attachSocketListeners`, `_consumeBytes`, `_drainIncoming`, `_ensureInboundFrameReservation`, `_flushOutbound`, `_normalizeReadState`, `_onClose`, `_onData`, `_onDrain`, `_onError`, `_onTimeout`, `_peekCopyInto`, `_peekInt32LE`, `_readBytes`, `_releaseInboundFrame`, `_resolveNoResponse`, `_updateInboundFlowControl`, `_writeItem`, `command`, `connect`, `destroy`, `handshake`, `peekInt32LE`, `readBytes`, `readInt32LE`, `readUInt32LE`, `readUInt8`, `skip`, `skipCString`, `snapshot`

### `ConnectionPool`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_canCreate`, `_checkout`, `_cleanupWaiter`, `_createConnection`, `_drainWaitQueue`, `_enqueueAcquire`, `_ensureMinimum`, `_isIdleExpired`, `_notifyDrainWaiters`, `_pruneIdle`, `_rejectWaiter`, `_removeWaiter`, `_resolveWaiter`, `_scheduleIdlePrune`, `_shiftLiveWaiter`, `_takeAvailable`, `_totalConnections`, `acquire`, `clear`, `close`, `connect`, `health`, `release`, `snapshot`

### `Deadline`
Runtime type: `function`

**Static:** `from`

**Prototype:** `assert`, `cap`, `child`, `elapsedMS`, `enabled`, `expired`, `finite`, `phaseOptions`, `remainingMS`, `throwIfExpired`, `toJSON`

### `OperationContext`
Runtime type: `function`

**Static:** `create`

**Prototype:** None reflected

### `OperationExecutor`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_afterAcknowledgement`, `_buildCommand`, `execute`, `executeOnce`

### `RetryBudget`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `assertAvailable`, `attemptsRemaining`, `exhausted`, `next`, `retries`, `snapshot`

### `Model`
Runtime type: `function`

**Static:** `_attributeMeta`, `_cache`, `_cacheEngine`, `_client`, `_clientEpoch`, `_collection`, `_dbName`, `_dynamicMorphModels`, `_ensureHookStore`, `_extension`, `_hydrateMany`, `_hydrateOne`, `_invalidateAttrMeta`, `_isSchemaPath`, `_makeQueryCaster`, `_manager`, `_proxifyInstance`, `_queryCaster`, `_registry`, `_resolveClient`, `_resolveDbName`, `_runHooks`, `_schemaMeta`, `_schemaRule`, `_scopeRegistry`, `_studlyCase`, `_virtuals`, `aggregate`, `analyzeShardKey`, `appends`, `blindIndex`, `bulkWrite`, `casts`, `chunk`, `clearCaches`, `closeConnection`, `collectionName`, `compileDefinition`, `configureQueryAnalyzer`, `connection`, `count`, `countDocuments`, `create`, `createIndex`, `createIndexes`, `createSearchIndex`, `createSearchIndexes`, `createdAt`, `dataSize`, `database`, `decryptDocument`, `defaults`, `defineRelation`, `defineScope`, `deleteMany`, `deleteOne`, `deletedAt`, `describe`, `disconnect`, `distinct`, `drop`, `dropIndex`, `dropIndexes`, `dropSearchIndex`, `estimatedDocumentCount`, `exists`, `explain`, `fieldProtection`, `fieldProtector`, `fillable`, `find`, `findAllBy`, `findAndModify`, `findBy`, `findByEmail`, `findById`, `findByUsername`, `findOne`, `findOneAndDelete`, `findOneAndDeleteModel`, `findOneAndReplace`, `findOneAndUpdate`, `findOneAndUpdateModel`, `first`, `getDatabaseName`, `getIndexes`, `getShardDistribution`, `getShardVersion`, `globalScopes`, `guarded`, `hasScope`, `hidden`, `hideIndex`, `hookSummary`, `identityFields`, `insertMany`, `insertOne`, `invalidateDefinition`, `isCapped`, `latencyStats`, `latest`, `listIndexes`, `listSearchIndexes`, `mapReduce`, `mutate`, `native`, `oldest`, `onConnection`, `onDatabase`, `orderBy`, `persistencePolicies`, `pluck`, `plugin`, `post`, `pre`, `primaryKey`, `protectDocument`, `proxify`, `query`, `random`, `rawDb`, `reIndex`, `ready`, `register`, `registerAs`, `relation`, `relationDefinition`, `relations`, `remove`, `renameCollection`, `replaceOne`, `resolve`, `resolveScope`, `schema`, `schemaVersion`, `scope`, `select`, `serializeVirtuals`, `setCache`, `setClient`, `setDatabase`, `setFieldProtector`, `setManager`, `softDeletes`, `stats`, `storageSize`, `strict`, `tenantKey`, `timestamps`, `totalIndexSize`, `totalSize`, `unhideIndex`, `updateMany`, `updateOne`, `updateSearchIndex`, `updatedAt`, `use`, `useDB`, `useDatabase`, `useRegisteredValidator`, `useValidator`, `validate`, `validatorStrategy`, `versionKey`, `virtual`, `visible`, `watch`, `where`, `withoutScope`, `write`

**Prototype:** `_assertImmutableChanges`, `_assertPersistenceResult`, `_atomic`, `_buildIdentityFilter`, `_buildUpdate`, `_clearMutationState`, `_getCollection`, `_getCollectionOLD`, `_hasAtomicConflict`, `_identityPlanner`, `_markModified`, `_runCommittedHook`, `_studlyCase`, `addToSet`, `belongsTo`, `belongsToMany`, `belongsToManyInverse`, `belongsToManyRelation`, `belongsToRelation`, `decrement`, `delete`, `directModifiedPaths`, `domainEvents`, `except`, `fill`, `forceDelete`, `get`, `getOriginal`, `hasMany`, `hasManyRelation`, `hasManyThrough`, `hasOne`, `hasOneRelation`, `id`, `increment`, `isDirty`, `isModified`, `isNew`, `load`, `loadMissing`, `markModified`, `modifiedPaths`, `morphMany`, `morphTo`, `only`, `pull`, `pullDomainEvents`, `push`, `recordEvent`, `refresh`, `relation`, `relationLoaded`, `releaseEvents`, `replicate`, `restore`, `save`, `set`, `setRelation`, `syncOriginal`, `toJSON`, `toObject`, `toProtectedDocument`, `unset`, `unsetRelation`, `validate`, `validateAsync`, `wasChanged`

### `Mongo`
Runtime type: `function`

**Static:** `BSON`, `Binary`, `Collection`, `Decimal128`, `Double`, `GridFSBucket`, `Int32`, `Long`, `MaxKey`, `MinKey`, `ObjectId`, `RAW_DB`, `SHELL_PROXY`, `Timestamp`, `UUID`, `_app`, `_client`, `_dbName`, `_tryResolveClientFromApp`, `admin`, `clearClient`, `client`, `close`, `collection`, `command`, `configure`, `connect`, `context`, `db`, `diagnostics`, `disconnect`, `get`, `getClient`, `getCollection`, `getCollectionNames`, `getContext`, `getDB`, `getDbName`, `getMongo`, `getName`, `getSiblingDB`, `gridfs`, `hasClient`, `health`, `help`, `id`, `isObjectId`, `listCollections`, `listDatabases`, `metrics`, `objectId`, `ping`, `prometheus`, `query`, `rawDb`, `resolveClient`, `resolveDbName`, `runCommand`, `serverStatus`, `setApp`, `setApplication`, `setClient`, `setDbName`, `shell`, `startSession`, `stats`, `table`, `transaction`, `types`, `unitOfWork`, `unwrapDb`, `use`, `useCommandMiddleware`, `watch`, `withCollection`, `withSession`, `withTransaction`, `withUnitOfWork`

**Prototype:** None reflected

### `QueryBuilder`
Runtime type: `function`

**Static:** `TENANT_BYPASS`, `forgetMacro`, `freezeMacros`, `hasMacro`, `macros`, `registerMacro`

**Prototype:** `_applyOp`, `_applyOpInto`, `_applyPopulate`, `_applyRelationAggregates`, `_cacheTags`, `_castQueryValue`, `_effectiveFilter`, `_generateCacheKey`, `_nestedBuilder`, `_normalizePopulateConfig`, `_populateOne`, `_queryCaster`, `_scopeDocument`, `_terminalBuilder`, `_whereInto`, `addSelect`, `advise`, `allowDiskUse`, `applySpecification`, `assertPlan`, `budget`, `build`, `cache`, `chunk`, `chunkById`, `clone`, `collation`, `collect`, `comment`, `count`, `createOrFirst`, `cursor`, `cursorPaginate`, `dd`, `decrement`, `delete`, `doesntExist`, `dump`, `each`, `exec`, `executionPolicy`, `exists`, `explain`, `find`, `findById`, `findOneAndDelete`, `findOneAndUpdate`, `findOrFail`, `fingerprint`, `first`, `firstOrCreate`, `firstOrCreateAtomic`, `firstOrFail`, `forbidInMemorySort`, `forceDelete`, `fork`, `freeze`, `get`, `hint`, `immutable`, `inRandomOrder`, `increment`, `insert`, `inspect`, `join`, `latest`, `lazy`, `lean`, `leftJoin`, `limit`, `macro`, `maxDocumentsExamined`, `maxExaminedRatio`, `maxKeysExamined`, `maxTimeMS`, `mutable`, `mutate`, `offset`, `oldest`, `onlyTrashed`, `orWhere`, `orWhereGroup`, `orderBy`, `orderByAsc`, `orderByDesc`, `paginate`, `pluck`, `populate`, `project`, `readConcern`, `requireIndex`, `restore`, `scope`, `select`, `skip`, `snapshot`, `sole`, `specification`, `stream`, `take`, `tap`, `tenant`, `toArraySafe`, `toAst`, `unless`, `update`, `updateOrCreate`, `updateOrCreateAtomic`, `upsertMany`, `useMacro`, `value`, `when`, `where`, `whereAll`, `whereAny`, `whereBetween`, `whereExists`, `whereGroup`, `whereIn`, `whereLike`, `whereNone`, `whereNot`, `whereNotExists`, `whereNotIn`, `whereNotNull`, `whereNull`, `with`, `withCount`, `withExists`, `withGlobalScope`, `withTrashed`, `withoutCache`, `withoutGlobalScope`, `withoutGlobalScopes`, `withoutTenantScope`, `write`

### `Validator`
Runtime type: `function`

**Static:** `_checkRuleType`, `_checkType`, `_normalizeRule`, `castValue`, `compile`, `validate`, `validateAsync`, `validateAsyncDetailed`, `validateDetailed`

**Prototype:** None reflected

### `MongoRepository`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `all`, `collection`, `create`, `deleteWhere`, `find`, `findOrFail`, `firstWhere`, `newQuery`, `paginate`, `query`, `updateOrCreate`, `updateWhere`, `where`

### `TenantMongoRepository`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `create`, `query`

### `ModelFactory`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `afterCreating`, `afterMaking`, `count`, `create`, `createChunked`, `make`, `makeOne`, `state`

### `Factory`
Runtime type: `object`

**Static:** `definitions`

**Prototype:** None reflected

### `FactoryRegistry`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `define`, `factory`

### `QueryCacheCoordinator`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_deferInvalidation`, `_delete`, `_get`, `_load`, `_normalizeTags`, `_owned`, `_set`, `close`, `forget`, `generation`, `getOrFetch`, `invalidate`, `invalidateForCommand`, `key`, `remember`, `snapshot`

### `Relation`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_buildQuery`, `count`, `cursor`, `exists`, `first`, `get`, `limit`, `orderBy`, `paginate`, `populate`, `query`, `select`, `stream`, `where`

### `RelationDefinition`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `toPopulateConfig`

### `TenantManager`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_evict`, `bypass`, `client`, `close`, `current`, `run`, `scope`, `snapshot`

### `TenantContext`
Runtime type: `object`

**Static:** `capability`, `get`, `run`

**Prototype:** None reflected

### `UnitOfWork`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_admit`, `_collectAudit`, `_collectModelEvents`, `_persistAudit`, `_persistOutbox`, `afterCommit`, `afterRollback`, `attach`, `checkpoint`, `clear`, `detach`, `findIdentity`, `flush`, `persist`, `plan`, `record`, `remove`, `run`, `snapshot`, `transaction`

### `DomainEvent`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `toJSON`

### `AuditTrail`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_redact`, `createRecord`, `persist`, `record`, `snapshot`

### `OutboxDispatcher`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_assertPayload`, `_ownershipFilter`, `_resolveHandler`, `_retryDelay`, `claim`, `renew`, `run`, `snapshot`, `workOne`

### `Schema`
Runtime type: `function`

**Static:** `_manager`, `collMod`, `connection`, `create`, `createView`, `diff`, `drop`, `dropIfExists`, `dropIndexIfExists`, `ensureCollection`, `for`, `hasCollection`, `inspect`, `manager`, `rename`, `syncIndexes`, `table`

**Prototype:** None reflected

### `SchemaManager`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `collMod`, `collection`, `create`, `createView`, `database`, `diff`, `drop`, `dropIfExists`, `dropIndexIfExists`, `ensureCollection`, `hasCollection`, `inspect`, `rename`, `syncIndexes`, `table`

### `Blueprint`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_columnProxy`, `boolean`, `build`, `capped`, `changeStreamPreAndPostImages`, `clusteredIndex`, `collation`, `date`, `expireAfterSeconds`, `export`, `geo2d`, `geo2dsphere`, `hashed`, `index`, `json`, `number`, `objectId`, `string`, `text`, `timeSeries`, `ttl`, `unique`, `validator`, `wildcard`

### `Migrator`
Runtime type: `function`

**Static:** `rollback`, `run`, `status`

**Prototype:** `_applyMigration`, `_migrationContext`, `_revertMigration`, `_rollbackUnlocked`, `_runUnlocked`, `acquireLock`, `backfillRepo`, `batchesToRollback`, `collection`, `createBackfill`, `createOnlineCoordinator`, `currentBatch`, `database`, `ensureRepoExists`, `files`, `importMigration`, `journalRepo`, `latestJournalStates`, `lockRepo`, `nextBatch`, `onlineRepo`, `ran`, `ranDetailed`, `refresh`, `repo`, `reset`, `rollback`, `run`, `schemaManifest`, `status`, `validateChecksums`, `withLock`

### `MigrationLease`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `assert`, `release`, `renew`, `snapshot`, `start`

### `RawMongoExtensions`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `freeze`, `get`, `register`, `registry`, `require`, `snapshot`

### `ExtensionRegistry`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `clear`, `clone`, `entries`, `freeze`, `frozen`, `get`, `has`, `names`, `register`, `registerMany`, `require`, `size`, `snapshot`, `unregister`, `values`

### `RawMongoMetrics`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_admit`, `_normalizeLabels`, `_onCardinalityFailure`, `gauge`, `increment`, `observe`, `prometheus`, `recordCommand`, `recordEvent`, `recordPool`, `recordPoolSnapshot`, `recordRetry`, `snapshot`

### `RawMongoServiceProvider`
Runtime type: `function`

**Static:** `dependencies`, `priority`

**Prototype:** `_bindSingleton`, `boot`, `close`, `register`, `teardown`

### `MemoryMongoClient`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `capabilities`, `close`, `connect`, `db`, `executeCommand`, `startSession`, `withSession`

### `MemoryDb`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `collection`, `collections`, `command`, `createCollection`, `dropCollection`, `dropDatabase`, `listCollections`

### `MemoryCollection`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_delete`, `_update`, `aggregate`, `all`, `countDocuments`, `createIndex`, `createIndexes`, `deleteMany`, `deleteOne`, `distinct`, `dropIndex`, `dropIndexes`, `estimatedDocumentCount`, `find`, `findOne`, `findOneAndDelete`, `findOneAndReplace`, `findOneAndUpdate`, `insertMany`, `insertOne`, `listIndexes`, `replaceOne`, `seed`, `updateMany`, `updateOne`, `watch`

### `MemoryCursor`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_materialize`, `batchSize`, `close`, `collation`, `hasNext`, `hint`, `limit`, `maxTimeMS`, `next`, `project`, `skip`, `sort`, `toArray`, `tryNext`

### `ScriptedConnection`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `command`, `connect`, `destroy`, `enqueue`

### `FakeClock`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `clearTimeout`, `setTimeout`, `snapshot`, `tick`

### `FieldProtector`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `_key`, `addKey`, `blindIndex`, `compareBlindIndex`, `decrypt`, `decryptDocument`, `encrypt`, `isProtected`, `protectDocument`, `protectUpdate`, `rotate`, `snapshot`

### `RawMongoManager`
Runtime type: `function`

**Static:** None reflected

**Prototype:** `add`, `client`, `close`, `connect`, `currentName`, `db`, `factory`, `has`, `model`, `run`, `setDefault`, `snapshot`

### `ModelDefinition`
Runtime type: `function`

**Static:** `compile`, `has`, `invalidate`

**Prototype:** `toJSON`

### `QueryAst`
Runtime type: `function`

**Static:** `fromBuilder`

**Prototype:** `compile`, `effectivePredicate`, `toJSON`, `withExecution`, `withPredicate`

### `WritePlan`
Runtime type: `function`

**Static:** `fromUpdate`

**Prototype:** `_assertExpected`, `_assertNoConflict`, `_operator`, `addToSet`, `allowAll`, `arrayFilters`, `audit`, `clone`, `collation`, `comment`, `compile`, `currentDate`, `deadline`, `decrement`, `destructive`, `execute`, `expectAtLeast`, `expectAtMost`, `expectMatches`, `fork`, `hint`, `idempotency`, `increment`, `many`, `maximum`, `minimum`, `multiply`, `one`, `pipeline`, `pull`, `push`, `rename`, `session`, `set`, `setMany`, `setOnInsert`, `unset`, `upsert`

## RawBSON public surfaces

### `root`
Source: `src/index.js` — verified exports: **83**
<details><summary>Exact export names</summary>

```text
BSONAccessorError
BSONConfigurationError
BSONDepthError
BSONDuplicateKeyError
BSONEncodingError
BSONEnterpriseError
BSONError
BSONLimitError
BSONMalformedDocumentError
BSONOffsetError
BSONOwnershipError
BSONRegExp
BSONRuntimeError
BSONSymbol
BSONType
BSONValue
BSONVersionError
BSONWorkBudgetError
BSON_PROFILES
Binary
BsonArrayView
BsonBufferLease
BsonDecodeStream
BsonDocumentFramer
BsonDocumentView
BsonElementView
BsonEncodeStream
BsonHealth
BsonMetrics
BsonRuntime
BufferLease
ByteArena
ByteUtils
Code
DBRef
Decimal128
DecoderBuilder
Double
EJSON
EncoderBuilder
Int32
Long
MaxKey
MinKey
NumberUtils
ObjectId
RawMongoBsonCodec
Timestamp
UUID
WireMessage
calculateObjectSize
constants
createBSON
createDecodeStream
createDocumentFramer
createEncodeStream
createRawMongoCodec
decode
decodeBsonSequence
decoder
defaultRuntime
deserialize
deserializeAsync
deserializeStream
encode
encodeBsonSequence
encodeInto
encodeLeased
encoder
inspect
onDemand
resolveBsonProfile
serialize
serializeAsync
serializeDocument
serializeInto
serializeIntoBuffer
serializeLeased
serializeWithBufferAndIndex
setInternalBufferSize
sizeOf
validateBinaryVector
view
```
</details>

### `enterprise`
Source: `src/enterprise/index.js` — verified exports: **83**
<details><summary>Exact export names</summary>

```text
BSONAccessorError
BSONConfigurationError
BSONDepthError
BSONDuplicateKeyError
BSONEncodingError
BSONEnterpriseError
BSONError
BSONLimitError
BSONMalformedDocumentError
BSONOffsetError
BSONOwnershipError
BSONRegExp
BSONRuntimeError
BSONSymbol
BSONType
BSONValue
BSONVersionError
BSONWorkBudgetError
BSON_PROFILES
Binary
BsonArrayView
BsonBufferLease
BsonDecodeStream
BsonDocumentFramer
BsonDocumentView
BsonElementView
BsonEncodeStream
BsonHealth
BsonMetrics
BsonRuntime
BufferLease
ByteArena
ByteUtils
Code
DBRef
Decimal128
DecoderBuilder
Double
EJSON
EncoderBuilder
Int32
Long
MaxKey
MinKey
NumberUtils
ObjectId
RawMongoBsonCodec
Timestamp
UUID
WireMessage
calculateObjectSize
constants
createBSON
createDecodeStream
createDocumentFramer
createEncodeStream
createRawMongoCodec
decode
decodeBsonSequence
decoder
defaultRuntime
deserialize
deserializeAsync
deserializeStream
encode
encodeBsonSequence
encodeInto
encodeLeased
encoder
inspect
onDemand
resolveBsonProfile
serialize
serializeAsync
serializeDocument
serializeInto
serializeIntoBuffer
serializeLeased
serializeWithBufferAndIndex
setInternalBufferSize
sizeOf
validateBinaryVector
view
```
</details>

### `legacy`
Package target/import failed and is documented as a source gap: `Cannot find module './index.cjs'
Require stack:
- /mnt/data/rawmongo_handbook_work/source/bson/src/compat/v1/index.js
- /[stdin]`

### `ejson`
Source: `src/enterprise/ejson/index.js` — verified exports: **5**
<details><summary>Exact export names</summary>

```text
EJSON
deserialize
parse
serialize
stringify
```
</details>

### `onDemand`
Source: `src/enterprise/on-demand/index.js` — verified exports: **4**
<details><summary>Exact export names</summary>

```text
ByteUtils
NumberUtils
onDemand
parseToElements
```
</details>

### `document`
Source: `src/enterprise/document/index.js` — verified exports: **3**
<details><summary>Exact export names</summary>

```text
BsonArrayView
BsonDocumentView
BsonElementView
```
</details>

### `stream`
Source: `src/enterprise/stream/index.js` — verified exports: **9**
<details><summary>Exact export names</summary>

```text
BsonChunkQueue
BsonDecodeStream
BsonDocumentFramer
BsonEncodeStream
createDecodeStream
createDocumentFramer
createEncodeStream
decodeBsonSequence
encodeBsonSequence
```
</details>

### `rawmongo`
Source: `src/enterprise/integrations/rawmongo/index.js` — verified exports: **9**
<details><summary>Exact export names</summary>

```text
CRC32C_TABLE
FLAG_CHECKSUM_PRESENT
FLAG_EXHAUST_ALLOWED
FLAG_MORE_TO_COME
OP_MSG
RawMongoBsonCodec
WireMessage
crc32c
updateCrc32c
```
</details>

### `fluent`
Source: `src/enterprise/fluent/index.js` — verified exports: **2**
<details><summary>Exact export names</summary>

```text
DecoderBuilder
EncoderBuilder
```
</details>

### `memory`
Source: `src/enterprise/memory/index.js` — verified exports: **4**
<details><summary>Exact export names</summary>

```text
BsonBufferLease
BufferLease
ByteArena
nextPowerOfTwo
```
</details>

### `observability`
Source: `src/enterprise/observability/index.js` — verified exports: **2**
<details><summary>Exact export names</summary>

```text
BsonHealth
BsonMetrics
```
</details>

### `security`
Source: `src/enterprise/security/index.js` — verified exports: **14**
<details><summary>Exact export names</summary>

```text
BSONAccessorError
BSONConfigurationError
BSONDepthError
BSONDuplicateKeyError
BSONEncodingError
BSONEnterpriseError
BSONLimitError
BSONMalformedDocumentError
BSONOwnershipError
BSONWorkBudgetError
BsonBudget
descriptorInChain
readMethod
readProperty
```
</details>

### `compatibility`
Source: `src/enterprise/compatibility/index.js` — verified exports: **3**
<details><summary>Exact export names</summary>

```text
BSON_PROFILES
mergeBsonConfiguration
resolveBsonProfile
```
</details>

### `workers`
Source: `src/enterprise/workers/index.js` — verified exports: **4**
<details><summary>Exact export names</summary>

```text
CodecWorkerPool
containsBsonValue
requiresMainThreadSerialization
unpackGraph
```
</details>

### `testing`
Source: `src/enterprise/testing/index.js` — verified exports: **3**
<details><summary>Exact export names</summary>

```text
BsonFixtureFactory
BsonRecorder
createMalformedCorpus
```
</details>

### `config`
Source: `config/bson.js` — verified exports: **7**
<details><summary>Exact export names</summary>

```text
deserialize
limits
memory
observability
profile
serialize
workers
```
</details>

### `serviceProvider`
Source: `src/enterprise/foundation/BsonServiceProvider.js` — verified exports: **1**
<details><summary>Exact export names</summary>

```text
BsonServiceProvider
```
</details>

### `console`
Source: `src/enterprise/console/index.js` — verified exports: **11**
<details><summary>Exact export names</summary>

```text
BsonBenchCommand
BsonCompatibilityCommand
BsonDoctorCommand
BsonInspectCommand
LEGACY_EXPORTS
inspectFile
parseArgs
runBenchmark
runCli
runCompatibilityCheck
runDoctor
```
</details>

## RawBSON reflected classes

### `ObjectId`
Runtime type: `function`

**Static:** `cacheHexString`, `createFromBase64`, `createFromHexString`, `createFromTime`, `createPk`, `fromExtendedJSON`, `generate`, `getInc`, `index`, `is`, `isValid`, `validateHexString`


**Prototype:** `_bsontype`, `equals`, `getTimestamp`, `id`, `inspect`, `isCached`, `serializeInto`, `toExtendedJSON`, `toHexString`, `toJSON`, `toString`

### `Decimal128`
Runtime type: `function`

**Static:** `_fromString`, `fromExtendedJSON`, `fromString`, `fromStringWithRounding`


**Prototype:** `_bsontype`, `inspect`, `toExtendedJSON`, `toJSON`, `toString`

### `Long`
Runtime type: `function`

**Static:** `MAX_UNSIGNED_VALUE`, `MAX_VALUE`, `MIN_VALUE`, `NEG_ONE`, `ONE`, `TWO_PWR_24`, `UONE`, `UZERO`, `ZERO`, `_fromString`, `fromBigInt`, `fromBits`, `fromBytes`, `fromBytesBE`, `fromBytesLE`, `fromExtendedJSON`, `fromInt`, `fromNumber`, `fromString`, `fromStringStrict`, `fromValue`, `isLong`


**Prototype:** `__isLong__`, `_bsontype`, `add`, `and`, `comp`, `compare`, `div`, `divide`, `eq`, `equals`, `ge`, `getHighBits`, `getHighBitsUnsigned`, `getLowBits`, `getLowBitsUnsigned`, `getNumBitsAbs`, `greaterThan`, `greaterThanOrEqual`, `gt`, `gte`, `inspect`, `isEven`, `isNegative`, `isOdd`, `isPositive`, `isZero`, `lessThan`, `lessThanOrEqual`, `lt`, `lte`, `mod`, `modulo`, `mul`, `multiply`, `ne`, `neg`, `negate`, `neq`, `not`, `notEquals`, `or`, `rem`, `shiftLeft`, `shiftRight`, `shiftRightUnsigned`, `shl`, `shr`, `shr_u`, `shru`, `sub`, `subtract`, `toBigInt`, `toBytes`, `toBytesBE`, `toBytesLE`, `toExtendedJSON`, `toInt`, `toNumber`, `toSigned`, `toString`, `toUnsigned`, `xor`

### `Timestamp`
Runtime type: `function`

**Static:** `MAX_VALUE`, `fromBits`, `fromExtendedJSON`, `fromInt`, `fromNumber`, `fromString`


**Prototype:** `_bsontype`, `i`, `inspect`, `t`, `toExtendedJSON`, `toJSON`

### `Double`
Runtime type: `function`

**Static:** `fromExtendedJSON`, `fromString`


**Prototype:** `_bsontype`, `inspect`, `toExtendedJSON`, `toJSON`, `toString`, `valueOf`

### `Int32`
Runtime type: `function`

**Static:** `fromExtendedJSON`, `fromString`


**Prototype:** `_bsontype`, `inspect`, `toExtendedJSON`, `toJSON`, `toString`, `valueOf`

### `UUID`
Runtime type: `function`

**Static:** `bytesFromString`, `createFromBase64`, `createFromHexString`, `generate`, `isValid`, `isValidUUIDString`


**Prototype:** `equals`, `id`, `inspect`, `toBinary`, `toHexString`, `toJSON`, `toString`

### `Binary`
Runtime type: `function`

**Static:** `BSON_BINARY_SUBTYPE_DEFAULT`, `BUFFER_SIZE`, `SUBTYPE_BYTE_ARRAY`, `SUBTYPE_COLUMN`, `SUBTYPE_DEFAULT`, `SUBTYPE_ENCRYPTED`, `SUBTYPE_FUNCTION`, `SUBTYPE_MD5`, `SUBTYPE_SENSITIVE`, `SUBTYPE_USER_DEFINED`, `SUBTYPE_UUID`, `SUBTYPE_UUID_OLD`, `SUBTYPE_VECTOR`, `VECTOR_TYPE`, `createFromBase64`, `createFromHexString`, `fromBits`, `fromExtendedJSON`, `fromFloat32Array`, `fromInt8Array`, `fromPackedBits`


**Prototype:** `_bsontype`, `inspect`, `length`, `put`, `read`, `toBits`, `toExtendedJSON`, `toFloat32Array`, `toInt8Array`, `toJSON`, `toPackedBits`, `toString`, `toUUID`, `value`, `write`

### `MinKey`
Runtime type: `function`

**Static:** `fromExtendedJSON`


**Prototype:** `_bsontype`, `inspect`, `toExtendedJSON`

### `MaxKey`
Runtime type: `function`

**Static:** `fromExtendedJSON`


**Prototype:** `_bsontype`, `inspect`, `toExtendedJSON`

### `BsonDocumentView`
Runtime type: `function`

**Static:** None reflected


**Prototype:** `assertAvailable`, `byteLength`, `decodeElement`, `element`, `elements`, `entries`, `get`, `getInt32`, `getObjectId`, `getString`, `getView`, `has`, `index`, `keys`, `project`, `raw`, `release`, `retain`, `select`, `size`, `toJSON`, `toObject`, `toOwnedBuffer`, `values`

### `BsonArrayView`
Runtime type: `function`

**Static:** None reflected


**Prototype:** `at`, `elementAt`, `entries`, `keys`, `length`, `toArray`, `toJSON`, `values`

### `BsonElementView`
Runtime type: `function`

**Static:** None reflected


**Prototype:** `get`, `raw`, `type`, `valueLength`, `valueOffset`, `view`

### `BsonDecodeStream`
Runtime type: `function`

**Static:** None reflected


**Prototype:** `_flush`, `_transform`

### `BsonEncodeStream`
Runtime type: `function`

**Static:** None reflected


**Prototype:** `_transform`

### `BsonDocumentFramer`
Runtime type: `function`

**Static:** None reflected


**Prototype:** `_flush`, `_transform`, `bufferedBytes`, `feed`, `finish`

### `BsonBudget`
Runtime type: `function`

**Static:** None reflected


**Prototype:** `arrayItem`, `binaryBytes`, `depth`, `documentBytes`, `key`, `stringBytes`, `work`

### `ByteArena`
Runtime type: `function`

**Static:** None reflected


**Prototype:** `_release`, `acquire`, `clear`, `close`, `grow`, `setMinimumBytes`, `snapshot`

### `CodecWorkerPool`
Runtime type: `function`

**Static:** None reflected


**Prototype:** `close`, `deserialize`, `serialize`, `snapshot`

### `RawMongoBsonCodec`
Runtime type: `function`

**Static:** None reflected


**Prototype:** `close`, `decodeDocument`, `decodeOpMsg`, `encodeDocument`, `encodeDocumentLeased`, `encodeDocuments`, `encodeInto`, `encodeOpMsg`, `encodeOpMsgBatches`, `negotiate`, `nextRequestId`, `planWriteBatches`, `viewDocument`

### `WireMessage`
Runtime type: `function`

**Static:** None reflected


**Prototype:** `dispose`, `release`, `released`, `toBuffer`, `writeTo`, `writeToAsync`

### `BsonRuntime`
Runtime type: `function`

**Static:** None reflected


**Prototype:** `assertOpen`, `calculateObjectSize`, `close`, `decode`, `decoder`, `deserialize`, `deserializeAsync`, `deserializeStream`, `diagnostics`, `encode`, `encodeInto`, `encodeLeased`, `encoder`, `freeze`, `inspect`, `serialize`, `serializeAsync`, `serializeIntoBuffer`, `serializeLeased`, `serializeWithBufferAndIndex`, `setInternalBufferSize`, `sizeOf`, `view`, `withProfile`

### `EncoderBuilder`
Runtime type: `function`

**Static:** None reflected


**Prototype:** `checkKeys`, `encode`, `encodeAsync`, `functions`, `ignoreUndefined`, `into`, `lease`, `limits`, `minimumBuffer`, `profile`, `sizeOf`, `with`

### `DecoderBuilder`
Runtime type: `function`

**Static:** None reflected


**Prototype:** `bigInt64`, `bsonRegExp`, `decode`, `decodeAsync`, `limits`, `profile`, `promoteBuffers`, `promoteLongs`, `promoteValues`, `raw`, `utf8`, `view`, `with`

### `BsonHealth`
Runtime type: `function`

**Static:** None reflected


**Prototype:** `check`

### `BsonMetrics`
Runtime type: `function`

**Static:** None reflected


**Prototype:** `begin`, `increment`, `observe`, `prometheus`, `snapshot`

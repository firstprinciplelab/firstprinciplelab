'use strict';

export const DELIVERY_STATES = Object.freeze([
  'notAdmitted','queued','written','possiblyExecuted','serverRejected','acknowledged','outcomeUnknown',
]);

function copyArray(value) { return Array.isArray(value) ? value.slice() : []; }
function safeDetails(value) { return value && typeof value === 'object' ? { ...value } : null; }

/** Base error for every RawMongo layer. Existing fields remain stable; new fields are additive. */
export class RawMongoError extends Error {
  constructor(message = 'RawMongo error', options = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = options.name || this.constructor.name;
    this.code = options.code || 'RAWMONGO_ERROR';
    this.mongoCode = options.mongoCode ?? options.codeName ?? null;
    this.codeName = options.codeName ?? options.cause?.codeName ?? null;
    this.labels = copyArray(options.labels ?? options.errorLabels);
    this.errorLabels = this.labels;
    this.retryable = options.retryable === true;
    this.commandName = options.commandName || null;
    this.dbName = options.dbName || null;
    this.collectionName = options.collectionName || null;
    this.requestId = options.requestId ?? options.wireRequestId ?? null;
    this.wireRequestId = options.wireRequestId ?? (Number.isInteger(options.requestId) ? options.requestId : null);
    this.operationId = options.operationId || null;
    this.correlationId = options.correlationId || null;
    this.traceId = options.traceId || null;
    this.spanId = options.spanId || null;
    this.tenantId = options.tenantId ?? null;
    this.status = options.status ?? null;
    this.phase = options.phase || null;
    this.delivery = DELIVERY_STATES.includes(options.delivery) ? options.delivery : null;
    this.committed = options.committed === true || this.delivery === 'acknowledged';
    this.postCommit = options.postCommit === true;
    this.remediation = options.remediation || null;
    this.server = options.server || null;
    this.topologyVersion = options.topologyVersion || null;
    this.retryHistory = copyArray(options.retryHistory);
    this.details = safeDetails(options.details);
    if (Error.captureStackTrace) Error.captureStackTrace(this, this.constructor);
  }

  hasErrorLabel(label) { return this.labels.includes(label); }
  addErrorLabel(label) { if (label && !this.labels.includes(label)) this.labels.push(label); return this; }
  withContext(context = {}) {
    for (const key of ['commandName','dbName','collectionName','requestId','wireRequestId','operationId','correlationId','traceId','spanId','tenantId','phase','delivery','server','topologyVersion','remediation']) {
      if (this[key] == null && context[key] != null) this[key] = context[key];
    }
    if (!this.retryHistory.length && Array.isArray(context.retryHistory)) this.retryHistory = context.retryHistory.slice();
    if (context.committed === true || this.delivery === 'acknowledged') this.committed = true;
    if (context.postCommit === true) this.postCommit = true;
    return this;
  }
  toJSON() {
    return {
      name: this.name, message: this.message, code: this.code, mongoCode: this.mongoCode, codeName: this.codeName,
      labels: this.labels.slice(), retryable: this.retryable, commandName: this.commandName, dbName: this.dbName,
      collectionName: this.collectionName, requestId: this.requestId, wireRequestId: this.wireRequestId,
      operationId: this.operationId, correlationId: this.correlationId, traceId: this.traceId, spanId: this.spanId,
      tenantId: this.tenantId, status: this.status, phase: this.phase, delivery: this.delivery, committed: this.committed,
      postCommit: this.postCommit, remediation: this.remediation, server: this.server,
      topologyVersion: this.topologyVersion, retryHistory: this.retryHistory.slice(), details: this.details,
    };
  }
}

export class RawMongoConfigurationError extends RawMongoError {
  constructor(message = 'RawMongo configuration error', options = {}) { super(message, { code: 'RAWMONGO_CONFIGURATION_ERROR', retryable: false, ...options }); }
}
export class RawMongoProtocolError extends RawMongoError {
  constructor(message = 'MongoDB wire protocol error', options = {}) { super(message, { code: 'RAWMONGO_PROTOCOL_ERROR', retryable: false, phase: 'protocol', ...options }); }
}
export class RawMongoNetworkError extends RawMongoError {
  constructor(message = 'MongoDB network error', options = {}) { super(message, { code: 'RAWMONGO_NETWORK_ERROR', retryable: true, ...options }); }
}
export class RawMongoConnectionError extends RawMongoNetworkError {
  constructor(message = 'MongoDB connection error', options = {}) { super(message, { code: 'RAWMONGO_CONNECTION_ERROR', phase: options.phase || 'connect', ...options }); }
}
export class RawMongoAuthenticationError extends RawMongoConnectionError {
  constructor(message = 'MongoDB authentication failed', options = {}) { super(message, { code: 'RAWMONGO_AUTHENTICATION_ERROR', retryable: false, phase: 'authentication', ...options }); }
}
export class RawMongoTimeoutError extends RawMongoError {
  constructor(message = 'MongoDB operation timed out', options = {}) { super(message, { code: 'RAWMONGO_TIMEOUT', retryable: options.retryable !== false, ...options }); }
}
export class RawMongoAbortError extends RawMongoTimeoutError {
  constructor(message = 'MongoDB operation aborted', options = {}) { super(message, { code: 'RAWMONGO_ABORTED', retryable: false, ...options }); }
}
export class RawMongoPoolTimeoutError extends RawMongoTimeoutError {
  constructor(message = 'Connection pool wait queue timeout', options = {}) { super(message, { code: 'RAWMONGO_POOL_TIMEOUT', phase: 'poolCheckout', delivery: 'notAdmitted', ...options }); }
}
export class RawMongoPoolClosedError extends RawMongoError {
  constructor(message = 'Connection pool is closed', options = {}) { super(message, { code: 'RAWMONGO_POOL_CLOSED', retryable: false, phase: 'poolCheckout', delivery: 'notAdmitted', ...options }); }
}
export class RawMongoBackpressureError extends RawMongoError {
  constructor(message = 'MongoDB outbound admission queue is full', options = {}) { super(message, { code: 'RAWMONGO_BACKPRESSURE', retryable: true, phase: 'admission', delivery: 'notAdmitted', ...options }); }
}
export class RawMongoCommandError extends RawMongoError {
  constructor(message = 'MongoDB command failed', options = {}) { super(message, { code: 'RAWMONGO_COMMAND_ERROR', ...options }); }
}
export class RawMongoWriteError extends RawMongoCommandError {
  constructor(message = 'MongoDB write failed', options = {}) { super(message, { code: 'RAWMONGO_WRITE_ERROR', retryable: false, ...options }); this.writeErrors = copyArray(options.writeErrors); this.writeConcernError = options.writeConcernError || null; this.partialResult = options.partialResult || null; }
}
export class RawMongoDuplicateKeyError extends RawMongoWriteError {
  constructor(message = 'Duplicate key error', options = {}) { super(message, { code: 'RAWMONGO_DUPLICATE_KEY', retryable: false, ...options }); }
}
export class RawMongoValidationError extends RawMongoError {
  constructor(message = 'RawMongo validation error', options = {}) { super(message, { code: 'RAWMONGO_VALIDATION_ERROR', retryable: false, ...options }); this.errors = copyArray(options.errors); }
}
export class RawMongoTransactionError extends RawMongoError {
  constructor(message = 'RawMongo transaction error', options = {}) { super(message, { code: 'RAWMONGO_TRANSACTION_ERROR', ...options }); }
}
export class RawMongoPostDeliveryError extends RawMongoError {
  constructor(message = 'RawMongo post-delivery processing failed', options = {}) {
    super(message, {
      code: 'RAWMONGO_POST_DELIVERY_ERROR',
      retryable: false,
      phase: 'postAck',
      delivery: options.delivery || 'possiblyExecuted',
      committed: false,
      postCommit: false,
      remediation: 'Inspect the delivery state and retry only the failed local action; never repeat an outcome-sensitive database command automatically.',
      ...options,
    });
    this.result = options.result ?? null;
    this.outcomeUnknown = options.outcomeUnknown !== false;
  }
}

export class RawMongoOutcomeUnknownError extends RawMongoPostDeliveryError {
  constructor(message = 'MongoDB command outcome is unknown', options = {}) {
    super(message, { code: 'RAWMONGO_OUTCOME_UNKNOWN', delivery: 'outcomeUnknown', ...options });
  }
}

export class RawMongoPostCommitError extends RawMongoError {
  constructor(message = 'RawMongo post-commit processing failed', options = {}) {
    super(message, {
      code: 'RAWMONGO_POST_COMMIT_ERROR',
      retryable: false,
      phase: 'postAck',
      delivery: 'acknowledged',
      committed: true,
      postCommit: true,
      remediation: 'Retry only the failed post-commit action; never execute the database command again.',
      ...options,
    });
    this.failures = copyArray(options.failures);
    this.result = options.result ?? null;
  }
}
export class RawMongoCacheInvalidationError extends RawMongoPostCommitError {
  constructor(message = 'RawMongo cache invalidation failed after commit', options = {}) {
    super(message, { code: 'RAWMONGO_CACHE_INVALIDATION_ERROR', ...options });
  }
}
export class RawMongoResultCodecError extends RawMongoPostCommitError {
  constructor(message = 'RawMongo result codec failed after commit', options = {}) {
    super(message, { code: 'RAWMONGO_RESULT_CODEC_ERROR', ...options });
  }
}
export class RawMongoObserverError extends RawMongoPostCommitError {
  constructor(message = 'RawMongo observer failed after commit', options = {}) {
    super(message, { code: 'RAWMONGO_OBSERVER_ERROR', ...options });
  }
}
export class RawMongoPostCommitAggregateError extends RawMongoPostCommitError {
  constructor(message = 'One or more RawMongo post-commit actions failed', options = {}) {
    super(message, { code: 'RAWMONGO_POST_COMMIT_AGGREGATE_ERROR', ...options });
  }
}
export class RawMongoConcurrencyError extends RawMongoWriteError {
  constructor(message = 'RawMongo optimistic concurrency conflict', options = {}) { super(message, { code: 'RAWMONGO_CONCURRENCY_CONFLICT', retryable: false, ...options }); }
}
export class RawMongoIdentityConflictError extends RawMongoConcurrencyError {
  constructor(message = 'RawMongo model identity no longer matches persisted state', options = {}) {
    super(message, { code: 'RAWMONGO_IDENTITY_CONFLICT', ...options });
    this.reason = options.reason || options.details?.reason || 'unknown';
  }
}
export class RawMongoServerSelectionError extends RawMongoError {
  constructor(message = 'MongoDB server selection failed', options = {}) { super(message, { code: 'RAWMONGO_SERVER_SELECTION_ERROR', retryable: true, phase: 'serverSelection', delivery: 'notAdmitted', ...options }); }
}
export class RawMongoQueryPlanError extends RawMongoError {
  constructor(message = 'RawMongo query plan policy failed', options = {}) { super(message, { code: 'RAWMONGO_QUERY_PLAN_ERROR', retryable: false, phase: 'queryPlanning', ...options }); }
}
export class RawMongoWritePlanError extends RawMongoError {
  constructor(message = 'RawMongo write plan failed', options = {}) { super(message, { code: 'RAWMONGO_WRITE_PLAN_ERROR', retryable: false, phase: options.phase || 'writePlanning', ...options }); this.result = options.result ?? null; }
}
export class RawMongoCursorError extends RawMongoError {
  constructor(message = 'RawMongo cursor error', options = {}) { super(message, { code: 'RAWMONGO_CURSOR_ERROR', ...options }); }
}
export class RawMongoChangeStreamError extends RawMongoCursorError {
  constructor(message = 'RawMongo change stream error', options = {}) { super(message, { code: 'RAWMONGO_CHANGE_STREAM_ERROR', ...options }); }
}
export class RawMongoMigrationError extends RawMongoError {
  constructor(message = 'RawMongo migration error', options = {}) { super(message, { code: 'RAWMONGO_MIGRATION_ERROR', retryable: false, ...options }); }
}

export function mongoErrorLabels(error) {
  if (!error || typeof error !== 'object') return [];
  if (Array.isArray(error.labels)) return error.labels.slice();
  if (Array.isArray(error.errorLabels)) return error.errorLabels.slice();
  if (Array.isArray(error.cause?.errorLabels)) return error.cause.errorLabels.slice();
  return [];
}
export function isDuplicateKeyError(error) {
  const code = Number(error?.mongoCode ?? error?.code ?? error?.cause?.code);
  return [11000,11001,12582].includes(code) || /E11000|duplicate key/i.test(String(error?.message || ''));
}
export function commandResultError(result, options = {}) {
  if (!result || result.ok === 0) {
    return normalizeMongoError(Object.assign(new Error(result?.errmsg || result?.codeName || 'MongoDB command failed'), {
      code: result?.code, codeName: result?.codeName, errorLabels: result?.errorLabels,
    }), { ...options, details: result });
  }
  const writeErrors = Array.isArray(result.writeErrors) ? result.writeErrors : [];
  const writeConcernError = result.writeConcernError || null;
  if (writeErrors.length || writeConcernError) {
    const first = writeErrors[0] || writeConcernError;
    const ErrorType = isDuplicateKeyError(first) ? RawMongoDuplicateKeyError : RawMongoWriteError;
    return new ErrorType(first?.errmsg || 'MongoDB write failed', {
      ...options, mongoCode: first?.code, codeName: first?.codeName, labels: result.errorLabels,
      writeErrors, writeConcernError, details: result, delivery: 'serverRejected',
    });
  }
  return null;
}

export function normalizeMongoError(error, options = {}) {
  if (error instanceof RawMongoError) return error.withContext(options);
  const labels = mongoErrorLabels(error);
  const mongoCode = error?.mongoCode ?? error?.code ?? error?.cause?.code ?? null;
  const common = {
    ...options, cause: error, mongoCode, codeName: error?.codeName ?? error?.cause?.codeName,
    labels, retryable: labels.includes('RetryableWriteError') || labels.includes('TransientTransactionError') || options.retryable === true,
  };
  if (isDuplicateKeyError(error)) return new RawMongoDuplicateKeyError(error?.message || 'Duplicate key error', common);
  const code = String(error?.code || error?.codeName || '');
  const message = String(error?.message || error || 'MongoDB command failed');
  if (error?.name === 'AbortError' || /aborted|abort/i.test(message) || code.includes('ABORT')) return new RawMongoAbortError(message, common);
  if (/timeout|timed out|deadline/i.test(message) || code.includes('TIMEOUT')) return new RawMongoTimeoutError(message, common);
  if (/auth|authentication|SCRAM|sasl/i.test(message) && common.phase === 'authentication') return new RawMongoAuthenticationError(message, common);
  if (/ECONN|ENOTFOUND|EPIPE|socket|network|connection closed/i.test(message) || /^E[A-Z]+$/.test(code)) return new RawMongoNetworkError(message, common);
  return new RawMongoCommandError(message, common);
}

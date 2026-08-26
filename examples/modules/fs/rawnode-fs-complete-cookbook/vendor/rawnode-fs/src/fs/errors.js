'use strict';

const SECRET_KEY = /(?:secret|token|password|private.?key|access.?key|credential|account.?key|sas|signature|authorization|cookie)/i;

function safeValue(value, depth = 0, seen = new WeakSet()) {
  if (depth > 6) return '[truncated]';
  if (value == null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'string') return value.length > 2048 ? `${value.slice(0, 2048)}…` : value;
  if (typeof value === 'bigint') return value.toString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `[bytes:${value.byteLength}]`;
  if (value instanceof Error) return {
    name: value.name,
    code: value.code || null,
    message: value.message,
  };
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.slice(0, 100).map((entry) => safeValue(entry, depth + 1, seen));
  const output = {};
  for (const [key, entry] of Object.entries(value).slice(0, 100)) {
    output[key] = SECRET_KEY.test(key) ? '[redacted]' : safeValue(entry, depth + 1, seen);
  }
  return output;
}

export class RNFSError extends Error {
  constructor(message, options = {}) {
    super(message || 'RawNode filesystem error', options.cause === undefined ? undefined : { cause: options.cause });
    this.name = options.name || this.constructor.name || 'RNFSError';
    this.code = options.code || 'RNFS_ERROR';
    this.status = Number.isInteger(options.status) ? options.status : 500;
    this.retryable = options.retryable === true;
    this.details = options.details == null ? null : options.details;
    this.operationId = options.operationId || options.operation?.operationId || null;
    this.correlationId = options.correlationId || options.operation?.correlationId || null;
    this.delivery = options.delivery || options.operation?.delivery || null;
    this.committed = options.committed === true;
    this.expose = options.expose === true || this.status < 500;
    this.retryAfterMs = Number.isFinite(Number(options.retryAfterMs)) ? Math.max(0, Number(options.retryAfterMs)) : null;
  }

  withOperation(operation, overrides = {}) {
    if (!operation) return this;
    this.operationId ||= operation.operationId || null;
    this.correlationId ||= operation.correlationId || null;
    this.delivery = overrides.delivery || this.delivery || operation.delivery || null;
    this.committed = overrides.committed === true || this.committed === true;
    const operationDetails = typeof operation.toJSON === 'function'
      ? operation.toJSON({ includeSubject: false })
      : {
          operationId: operation.operationId || null,
          correlationId: operation.correlationId || null,
          delivery: operation.delivery || null,
        };
    this.details = {
      ...(this.details && typeof this.details === 'object' ? this.details : {}),
      operation: operationDetails,
      ...overrides.details,
    };
    return this;
  }

  toJSON(options = {}) {
    return {
      name: this.name,
      code: this.code,
      message: this.expose || options.exposeInternal === true ? this.message : 'Filesystem operation failed.',
      status: this.status,
      retryable: this.retryable,
      retryAfterMs: this.retryAfterMs,
      operationId: this.operationId,
      correlationId: this.correlationId,
      delivery: this.delivery,
      committed: this.committed,
      details: safeValue(this.details),
    };
  }
}

export class RNFSConfigurationError extends RNFSError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RNFSConfigurationError', code: options.code || 'RNFS_CONFIGURATION_ERROR', status: 500 });
  }
}

export class RNFSCapabilityError extends RNFSError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'RNFSCapabilityError', code: options.code || 'RNFS_CAPABILITY_UNSUPPORTED', status: 501 });
  }
}

export class RNFSOperationAbortedError extends RNFSError {
  constructor(message = 'Filesystem operation aborted', options = {}) {
    super(message, { ...options, name: 'RNFSOperationAbortedError', code: options.code || 'RNFS_ABORTED', status: options.status || 499, retryable: false });
  }
}

export class RNFSDeadlineExceededError extends RNFSError {
  constructor(message = 'Filesystem operation deadline exceeded', options = {}) {
    super(message, { ...options, name: 'RNFSDeadlineExceededError', code: options.code || 'RNFS_DEADLINE_EXCEEDED', status: options.status || 504, retryable: options.retryable !== false });
  }
}

export class RNFSAdmissionRejectedError extends RNFSError {
  constructor(message = 'Filesystem operation admission rejected', options = {}) {
    super(message, { ...options, name: 'RNFSAdmissionRejectedError', code: options.code || 'RNFS_ADMISSION_REJECTED', status: options.status || 503, retryable: options.retryable !== false });
  }
}

export class RNFSPreconditionFailedError extends RNFSError {
  constructor(message = 'Filesystem operation precondition failed', options = {}) {
    super(message, { ...options, name: 'RNFSPreconditionFailedError', code: options.code || 'RNFS_PRECONDITION_FAILED', status: options.status || 412, retryable: false });
  }
}

export class RNFSPartialCommitError extends RNFSError {
  constructor(message = 'Filesystem operation partially committed', options = {}) {
    super(message, { ...options, name: 'RNFSPartialCommitError', code: options.code || 'RNFS_PARTIAL_COMMIT', status: options.status || 500, retryable: false, committed: options.committed === true });
  }
}

export class RNFSIntegrityError extends RNFSError {
  constructor(message = 'Filesystem integrity verification failed', options = {}) {
    super(message, { ...options, name: 'RNFSIntegrityError', code: options.code || 'RNFS_INTEGRITY_FAILED', status: options.status || 422, retryable: false });
  }
}

export class RNFSSecurityError extends RNFSError {
  constructor(message = 'Filesystem security policy rejected the operation', options = {}) {
    super(message, { ...options, name: 'RNFSSecurityError', code: options.code || 'RNFS_SECURITY_REJECTED', status: options.status || 403, retryable: false });
  }
}

export function rnfsError(message, options = {}) {
  return new RNFSError(message, options);
}

export function notFound(message = 'File not found', details = null) {
  return new RNFSError(message, { code: 'RNFS_NOT_FOUND', status: 404, details });
}

export function forbidden(message = 'Filesystem access denied', details = null) {
  return new RNFSError(message, { code: 'RNFS_FORBIDDEN', status: 403, details });
}

export function conflict(message = 'Filesystem conflict', details = null) {
  return new RNFSError(message, { code: 'RNFS_CONFLICT', status: 409, details });
}

export function notImplemented(message = 'Filesystem operation is not implemented', details = null) {
  return new RNFSCapabilityError(message, { code: 'RNFS_NOT_IMPLEMENTED', status: 501, details });
}

export function badRequest(message = 'Invalid filesystem request', details = null) {
  return new RNFSError(message, { code: 'RNFS_BAD_REQUEST', status: 400, details });
}

export function readOnly(message = 'Filesystem mount is read-only', details = null) {
  return new RNFSError(message, { code: 'RNFS_READONLY', status: 403, details });
}

export function tooLarge(message = 'Filesystem payload too large', details = null) {
  return new RNFSError(message, { code: 'RNFS_TOO_LARGE', status: 413, details });
}

export function aborted(message = 'Filesystem operation aborted', details = null) {
  return new RNFSOperationAbortedError(message, { details });
}

export function deadlineExceeded(message = 'Filesystem operation deadline exceeded', details = null) {
  return new RNFSDeadlineExceededError(message, { details });
}

export function admissionRejected(message = 'Filesystem operation admission rejected', details = null) {
  return new RNFSAdmissionRejectedError(message, { details });
}

export function preconditionFailed(message = 'Filesystem operation precondition failed', details = null) {
  return new RNFSPreconditionFailedError(message, { details });
}

export function normalizeError(err, fallback = {}) {
  if (err instanceof RNFSError) {
    if (fallback.operation && typeof err.withOperation === 'function') err.withOperation(fallback.operation, fallback);
    return err;
  }

  if (err?.name === 'AbortError' || err?.code === 'ABORT_ERR') {
    const reason = fallback.operation?.signal?.reason;
    if (reason instanceof RNFSError) return reason.withOperation?.(fallback.operation) || reason;
    return new RNFSOperationAbortedError(err?.message || 'Filesystem operation aborted', {
      cause: err,
      details: fallback.details || null,
      operation: fallback.operation,
      delivery: fallback.delivery,
    });
  }

  const code = err?.code === 'ENOENT'
    ? 'RNFS_NOT_FOUND'
    : err?.code === 'EEXIST'
      ? 'RNFS_CONFLICT'
      : err?.code === 'EACCES' || err?.code === 'EPERM'
        ? 'RNFS_FORBIDDEN'
        : (fallback.code || 'RNFS_ERROR');
  const status = code === 'RNFS_NOT_FOUND'
    ? 404
    : code === 'RNFS_CONFLICT'
      ? 409
      : code === 'RNFS_FORBIDDEN'
        ? 403
        : (fallback.status || 500);

  const normalized = new RNFSError(err?.message || String(err), {
    code,
    status,
    retryable: fallback.retryable === true,
    cause: err,
    details: fallback.details || null,
    operation: fallback.operation,
    delivery: fallback.delivery,
    committed: fallback.committed,
  });
  if (fallback.operation) normalized.withOperation(fallback.operation, fallback);
  return normalized;
}

export function serializeRNFSError(error, options = {}) {
  return error instanceof RNFSError
    ? error.toJSON(options)
    : normalizeError(error).toJSON(options);
}

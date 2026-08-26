'use strict';

const STATUS_BY_CODE = Object.freeze({
  HASH_CONFIGURATION_ERROR: 500,
  HASH_POLICY_VIOLATION: 400,
  HASH_WEAK_PARAMETER: 400,
  HASH_DECODE_ERROR: 400,
  HASH_OVERSIZE: 413,
  HASH_QUEUE_FULL: 503,
  HASH_QUEUE_TIMEOUT: 503,
  HASH_OPERATION_TIMEOUT: 504,
  HASH_ABORTED: 499,
  HASH_STATE_ERROR: 409,
  HASH_RUNTIME_UNSUPPORTED: 501,
  HASH_SECRET_RESOLUTION_FAILED: 500,
  HASH_WORKER_ERROR: 500,
  HASH_PLUGIN_ERROR: 500,
  HASH_HOOK_ERROR: 500,
});

export class HashError extends Error {
  constructor(message, options = {}) {
    super(String(message || 'RawNode Hash error'), options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || this.constructor.name;
    this.code = options.code || 'HASH_ERROR';
    this.status = Number.isInteger(options.status) ? options.status : (STATUS_BY_CODE[this.code] || 500);
    this.retryable = options.retryable === true;
    this.expose = options.expose === true || this.status < 500;
    this.details = options.details === undefined ? null : options.details;
    if (options.operation) this.operation = String(options.operation);
  }

  toJSON() {
    return Object.freeze({
      name: this.name,
      code: this.code,
      message: this.message,
      status: this.status,
      retryable: this.retryable,
      details: this.details,
    });
  }
}

export class HashConfigurationError extends HashError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'HashConfigurationError', code: options.code || 'HASH_CONFIGURATION_ERROR', status: 500 });
  }
}

export class HashPolicyError extends HashError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'HashPolicyError', code: options.code || 'HASH_POLICY_VIOLATION', status: 400, expose: true });
  }
}

export class HashDecodeError extends HashError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'HashDecodeError', code: options.code || 'HASH_DECODE_ERROR', status: 400, expose: true });
  }
}

export class HashWeakParameterError extends HashPolicyError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'HashWeakParameterError', code: options.code || 'HASH_WEAK_PARAMETER' });
  }
}

export class HashOversizeError extends HashError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'HashOversizeError', code: options.code || 'HASH_OVERSIZE', status: 413, expose: true });
  }
}

export class HashStateError extends HashError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'HashStateError', code: options.code || 'HASH_STATE_ERROR', status: 409 });
  }
}

export class HashAbortError extends HashError {
  constructor(message = 'Hash operation aborted', options = {}) {
    super(message, { ...options, name: 'AbortError', code: options.code || 'HASH_ABORTED', status: 499, expose: true });
  }
}

export class HashDeadlineError extends HashAbortError {
  constructor(message = 'Hash operation deadline exceeded', options = {}) {
    super(message, { ...options, name: 'HashDeadlineError', code: options.code || 'HASH_OPERATION_TIMEOUT', status: 504, retryable: true });
  }
}

export class HashQueueFullError extends HashError {
  constructor(message = 'Hash KDF queue is full', options = {}) {
    super(message, { ...options, name: 'HashQueueFullError', code: options.code || 'HASH_QUEUE_FULL', status: 503, retryable: true });
  }
}

export class HashQueueTimeoutError extends HashError {
  constructor(message = 'Hash KDF task expired in queue', options = {}) {
    super(message, { ...options, name: 'HashQueueTimeoutError', code: options.code || 'HASH_QUEUE_TIMEOUT', status: 503, retryable: true });
  }
}

export class HashRuntimeUnsupportedError extends HashError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'HashRuntimeUnsupportedError', code: options.code || 'HASH_RUNTIME_UNSUPPORTED', status: 501 });
  }
}

export class HashSecretResolutionError extends HashError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'HashSecretResolutionError', code: options.code || 'HASH_SECRET_RESOLUTION_FAILED', status: 500 });
  }
}

export class HashWorkerError extends HashError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'HashWorkerError', code: options.code || 'HASH_WORKER_ERROR', status: 500, retryable: options.retryable === true });
  }
}

// Additive aliases used by earlier enterprise drafts and by integrations.
export const HashCapacityError = HashQueueFullError;
export const HashTimeoutError = HashDeadlineError;

const LEGACY_CODE_MAP = Object.freeze({
  DecodeError: HashDecodeError,
  WeakParamError: HashWeakParameterError,
  PolicyViolationError: HashPolicyError,
  OversizeError: HashOversizeError,
  BusyError: HashQueueFullError,
  TimeoutError: HashDeadlineError,
  AbortError: HashAbortError,
  StateError: HashStateError,
  UnsupportedAlgorithmError: HashRuntimeUnsupportedError,
  PepperResolutionError: HashSecretResolutionError,
  WorkerError: HashWorkerError,
  HashConfigurationError,
});

const MODERN_CODE_MAP = Object.freeze({
  HASH_CONFIGURATION_ERROR: HashConfigurationError,
  HASH_POLICY_VIOLATION: HashPolicyError,
  HASH_WEAK_PARAMETER: HashWeakParameterError,
  HASH_DECODE_ERROR: HashDecodeError,
  HASH_OVERSIZE: HashOversizeError,
  HASH_QUEUE_FULL: HashQueueFullError,
  HASH_QUEUE_TIMEOUT: HashQueueTimeoutError,
  HASH_OPERATION_TIMEOUT: HashDeadlineError,
  HASH_ABORTED: HashAbortError,
  HASH_STATE_ERROR: HashStateError,
  HASH_RUNTIME_UNSUPPORTED: HashRuntimeUnsupportedError,
  HASH_SECRET_RESOLUTION_FAILED: HashSecretResolutionError,
  HASH_WORKER_ERROR: HashWorkerError,
});

/** Compatibility factory used by the original core modules. */
export function err(code, message, details) {
  const Ctor = LEGACY_CODE_MAP[code] || MODERN_CODE_MAP[code] || HashError;
  const error = new Ctor(message, { code, details });
  // Keep the historical error name/code where callers inspect it.
  if (LEGACY_CODE_MAP[code]) {
    error.name = code;
    error.code = code;
  }
  return error;
}

export function hashError(code, message, details, options = {}) {
  const Ctor = LEGACY_CODE_MAP[code] || MODERN_CODE_MAP[code] || HashError;
  return new Ctor(message, { ...options, code, details });
}

export function normalizeHashError(error, fallbackCode = 'HASH_ERROR', operation = undefined) {
  if (error instanceof HashError) return error;
  return new HashError(error?.message || String(error), {
    code: error?.code || fallbackCode,
    name: error?.name || 'HashError',
    cause: error instanceof Error ? error : undefined,
    operation,
  });
}

export function safeError(error) {
  const normalized = normalizeHashError(error);
  return Object.freeze({
    name: normalized.name,
    code: normalized.code,
    message: normalized.message,
    retryable: normalized.retryable,
    status: normalized.status,
  });
}

export default HashError;

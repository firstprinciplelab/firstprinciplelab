'use strict';

export class UniversalValidationError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || 'UniversalValidationError';
    this.code = options.code || 'UNIVERSAL_VALIDATION_ERROR';
    this.status = Number.isInteger(options.status) ? options.status : 422;
    this.details = options.details || null;
    this.retryable = options.retryable === true;
  }
}

export class UniversalValidationConfigurationError extends UniversalValidationError {
  constructor(message, options = {}) { super(message, { ...options, name: 'UniversalValidationConfigurationError', code: options.code || 'VALIDATION_CONFIGURATION_ERROR', status: 500 }); }
}
export class UniversalValidationLimitError extends UniversalValidationError {
  constructor(limit, actual, maximum, options = {}) { super(`Validation limit [${limit}] exceeded.`, { ...options, name: 'UniversalValidationLimitError', code: 'VALIDATION_LIMIT_EXCEEDED', status: 413, details: { ...(options.details || {}), limit, actual, maximum } }); }
}
export class UniversalValidationAbortError extends UniversalValidationError {
  constructor(message = 'Validation was aborted.', options = {}) { super(message, { ...options, name: 'UniversalValidationAbortError', code: 'VALIDATION_ABORTED', status: 499, retryable: true }); }
}
export class UniversalValidationDeadlineError extends UniversalValidationError {
  constructor(message = 'Validation deadline exceeded.', options = {}) { super(message, { ...options, name: 'UniversalValidationDeadlineError', code: 'VALIDATION_DEADLINE_EXCEEDED', status: 504, retryable: true }); }
}
export class UniversalValidationQueueError extends UniversalValidationError {
  constructor(message = 'Validation queue capacity exceeded.', options = {}) { super(message, { ...options, name: 'UniversalValidationQueueError', code: options.code || 'VALIDATION_QUEUE_FULL', status: 429, retryable: true }); }
}

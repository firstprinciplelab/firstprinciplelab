'use strict';

class ValidationError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || 'ValidationError';
    this.code = options.code || 'VALIDATION_ERROR';
    this.status = options.status || 422;
    this.details = options.details || null;
  }
}

class ValidationConfigurationError extends ValidationError {
  constructor(message, details = null, cause = undefined) {
    super(message, {
      name: 'ValidationConfigurationError',
      code: 'VALIDATION_CONFIGURATION_ERROR',
      status: 500,
      details,
      cause,
    });
  }
}

class ValidationAsyncRequiredError extends ValidationError {
  constructor(rules = []) {
    super('This schema contains asynchronous rules. Use validateAsync() instead of validate().', {
      name: 'ValidationAsyncRequiredError',
      code: 'ASYNC_VALIDATION_REQUIRED',
      status: 500,
      details: { rules },
    });
  }
}

class ValidationLimitError extends ValidationError {
  constructor(limit, actual, maximum) {
    super(`Validation input exceeded ${limit} (${actual} > ${maximum}).`, {
      name: 'ValidationLimitError',
      code: 'VALIDATION_LIMIT_EXCEEDED',
      status: 413,
      details: { limit, actual, maximum },
    });
  }
}

class ValidationAbortError extends ValidationError {
  constructor(message = 'Validation was aborted.', options = {}) {
    super(message, {
      name: 'ValidationAbortError',
      code: options.code || 'VALIDATION_ABORTED',
      status: options.status || 499,
      details: options.details || null,
      cause: options.cause,
    });
  }
}

class ValidationAdapterError extends ValidationError {
  constructor(message, details = null, cause = undefined) {
    super(message, {
      name: 'ValidationAdapterError',
      code: 'VALIDATION_ADAPTER_ERROR',
      status: 500,
      details,
      cause,
    });
  }
}

module.exports = {
  ValidationError,
  ValidationConfigurationError,
  ValidationAsyncRequiredError,
  ValidationLimitError,
  ValidationAbortError,
  ValidationAdapterError,
};



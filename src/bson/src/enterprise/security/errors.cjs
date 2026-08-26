'use strict';

const { BSONError, BSONOffsetError } = require('../internal/core-api.cjs');

class RawNodeBSONError extends BSONError {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.code = options.code || 'BSON_ENTERPRISE_ERROR';
    this.path = options.path;
    this.offset = options.offset;
    this.expected = options.expected;
    this.actual = options.actual;
    this.profile = options.profile;
    this.retryable = options.retryable === true;
    this.details = options.details ? Object.freeze({ ...options.details }) : undefined;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      path: this.path,
      offset: this.offset,
      expected: this.expected,
      actual: this.actual,
      profile: this.profile,
      retryable: this.retryable,
      details: this.details,
    };
  }
}

class BSONLimitError extends RawNodeBSONError {
  get name() { return 'BSONLimitError'; }
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'BSON_LIMIT_EXCEEDED' });
  }
}

class BSONDepthError extends BSONLimitError {
  get name() { return 'BSONDepthError'; }
  constructor(depth, maximum, options = {}) {
    super(`BSON depth ${depth} exceeds configured maximum ${maximum}`, {
      ...options,
      code: 'BSON_MAX_DEPTH_EXCEEDED',
      actual: depth,
      expected: maximum,
    });
  }
}

class BSONWorkBudgetError extends BSONLimitError {
  get name() { return 'BSONWorkBudgetError'; }
  constructor(actual, maximum, options = {}) {
    super(`BSON work budget ${actual} exceeds configured maximum ${maximum}`, {
      ...options,
      code: 'BSON_WORK_BUDGET_EXCEEDED',
      actual,
      expected: maximum,
    });
  }
}

class BSONDuplicateKeyError extends RawNodeBSONError {
  get name() { return 'BSONDuplicateKeyError'; }
  constructor(key, options = {}) {
    super(`Duplicate BSON key encountered: ${key}`, {
      ...options,
      code: 'BSON_DUPLICATE_KEY',
      details: { ...(options.details || {}), key },
    });
  }
}

class BSONAccessorError extends RawNodeBSONError {
  get name() { return 'BSONAccessorError'; }
  constructor(key, options = {}) {
    super(`Accessor property is not permitted during BSON serialization: ${key}`, {
      ...options,
      code: 'BSON_ACCESSOR_REJECTED',
      details: { ...(options.details || {}), key },
    });
  }
}

class BSONOwnershipError extends RawNodeBSONError {
  get name() { return 'BSONOwnershipError'; }
  constructor(message, options = {}) {
    super(message, { ...options, code: 'BSON_OWNERSHIP_ERROR' });
  }
}

class BSONMalformedDocumentError extends BSONOffsetError {
  constructor(message, offset, options = {}) {
    super(message, offset, options.cause ? { cause: options.cause } : undefined);
    this.code = options.code || 'BSON_MALFORMED_DOCUMENT';
    this.path = options.path;
    this.expected = options.expected;
    this.actual = options.actual;
    this.profile = options.profile;
  }
}

class BSONWorkerError extends RawNodeBSONError {
  get name() { return 'BSONWorkerError'; }
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'BSON_WORKER_ERROR' });
  }
}

class BSONConfigurationError extends RawNodeBSONError {
  get name() { return 'BSONConfigurationError'; }
  constructor(message, options = {}) {
    super(message, { ...options, code: 'BSON_CONFIGURATION_ERROR' });
  }
}

module.exports = {
  RawNodeBSONError,
  BSONLimitError,
  BSONDepthError,
  BSONWorkBudgetError,
  BSONDuplicateKeyError,
  BSONAccessorError,
  BSONOwnershipError,
  BSONMalformedDocumentError,
  BSONWorkerError,
  BSONConfigurationError,
};

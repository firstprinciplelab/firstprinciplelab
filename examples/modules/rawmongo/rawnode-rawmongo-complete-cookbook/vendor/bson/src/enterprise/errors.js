'use strict';

const { BSONError, BSONOffsetError, BSONRuntimeError } = require('../error');

class BSONEnterpriseError extends BSONError {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.code = options.code || 'BSON_ENTERPRISE_ERROR';
    this.offset = options.offset;
    this.path = options.path;
    this.expected = options.expected;
    this.actual = options.actual;
    this.profile = options.profile;
    this.retryable = options.retryable === true;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      offset: this.offset,
      path: this.path,
      expected: this.expected,
      actual: this.actual,
      profile: this.profile,
      retryable: this.retryable,
    };
  }
}

class BSONConfigurationError extends BSONEnterpriseError {
  get name() { return 'BSONConfigurationError'; }
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'BSON_CONFIGURATION_ERROR' });
  }
}

class BSONLimitError extends BSONEnterpriseError {
  get name() { return 'BSONLimitError'; }
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'BSON_LIMIT_EXCEEDED' });
  }
}

class BSONDepthError extends BSONLimitError {
  get name() { return 'BSONDepthError'; }
  constructor(depth, maximum, options = {}) {
    super(`BSON nesting depth ${depth} exceeds configured maximum ${maximum}`, {
      ...options,
      code: 'BSON_MAX_DEPTH_EXCEEDED',
      expected: maximum,
      actual: depth,
    });
  }
}

class BSONWorkBudgetError extends BSONLimitError {
  get name() { return 'BSONWorkBudgetError'; }
  constructor(workUnits, maximum, options = {}) {
    super(`BSON work budget ${workUnits} exceeds configured maximum ${maximum}`, {
      ...options,
      code: 'BSON_WORK_BUDGET_EXCEEDED',
      expected: maximum,
      actual: workUnits,
    });
  }
}

class BSONDuplicateKeyError extends BSONEnterpriseError {
  get name() { return 'BSONDuplicateKeyError'; }
  constructor(key, options = {}) {
    super(`Duplicate BSON key encountered: ${key}`, {
      ...options,
      code: 'BSON_DUPLICATE_KEY',
      path: options.path || key,
    });
    this.key = key;
  }
}

class BSONAccessorError extends BSONEnterpriseError {
  get name() { return 'BSONAccessorError'; }
  constructor(key, options = {}) {
    super(`Accessor property is not permitted by the active BSON profile: ${key}`, {
      ...options,
      code: 'BSON_ACCESSOR_REJECTED',
      path: options.path || key,
    });
    this.key = key;
  }
}

class BSONOwnershipError extends BSONEnterpriseError {
  get name() { return 'BSONOwnershipError'; }
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'BSON_OWNERSHIP_ERROR' });
  }
}

class BSONMalformedDocumentError extends BSONOffsetError {
  constructor(message, offset, options = {}) {
    super(message, offset, options.cause ? { cause: options.cause } : undefined);
    this.code = options.code || 'BSON_MALFORMED_DOCUMENT';
    this.path = options.path;
    this.expected = options.expected;
    this.actual = options.actual;
  }
}

class BSONEncodingError extends BSONRuntimeError {
  constructor(message, options = {}) {
    super(message);
    this.code = options.code || 'BSON_ENCODING_ERROR';
    this.path = options.path;
    this.offset = options.offset;
  }
}

module.exports = {
  BSONEnterpriseError,
  BSONConfigurationError,
  BSONLimitError,
  BSONDepthError,
  BSONWorkBudgetError,
  BSONDuplicateKeyError,
  BSONAccessorError,
  BSONOwnershipError,
  BSONMalformedDocumentError,
  BSONEncodingError,
};

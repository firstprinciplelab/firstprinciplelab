'use strict';

export class AccessError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = this.constructor.name;
    this.code = options.code || 'ACCESS_ERROR';
    this.status = options.status || 500;
    this.details = options.details || null;
    this.cause = options.cause;
  }
}

export class AccessDeniedError extends AccessError {
  constructor(message = 'This action is unauthorized.', options = {}) {
    super(message, { code: 'ACCESS_DENIED', status: 403, ...options });
  }
}

export class AccessConfigurationError extends AccessError {
  constructor(message, options = {}) {
    super(message, { code: 'ACCESS_CONFIGURATION_ERROR', status: 500, ...options });
  }
}

export class AccessInputError extends AccessError {
  constructor(message, options = {}) {
    super(message, { code: 'ACCESS_INPUT_ERROR', status: 422, ...options });
  }
}

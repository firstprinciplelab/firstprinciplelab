'use strict';

export class MiddlewareFoundationError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || 'MiddlewareFoundationError';
    this.code = options.code || 'MIDDLEWARE_FOUNDATION_ERROR';
    this.status = Number(options.status || 500);
    this.expose = options.expose === true;
    this.retryable = options.retryable === true;
    this.details = options.details || null;
  }
}

export class MiddlewareRegistrationError extends MiddlewareFoundationError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'MiddlewareRegistrationError', code: options.code || 'MIDDLEWARE_REGISTRATION_ERROR' });
  }
}

export class MiddlewareGroupError extends MiddlewareFoundationError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'MiddlewareGroupError', code: options.code || 'MIDDLEWARE_GROUP_ERROR' });
  }
}

export class MiddlewareTimeoutError extends MiddlewareFoundationError {
  constructor(message = 'Request middleware deadline exceeded.', options = {}) {
    super(message, { ...options, name: 'MiddlewareTimeoutError', code: 'MIDDLEWARE_TIMEOUT', status: 504, expose: true, retryable: true });
  }
}

export class MiddlewareConcurrencyError extends MiddlewareFoundationError {
  constructor(message = 'Route concurrency capacity is exhausted.', options = {}) {
    super(message, { ...options, name: 'MiddlewareConcurrencyError', code: 'MIDDLEWARE_CONCURRENCY_EXHAUSTED', status: 503, expose: true, retryable: true });
  }
}

export class MiddlewareIdempotencyError extends MiddlewareFoundationError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'MiddlewareIdempotencyError', code: options.code || 'MIDDLEWARE_IDEMPOTENCY_ERROR', status: options.status || 409, expose: true });
  }
}

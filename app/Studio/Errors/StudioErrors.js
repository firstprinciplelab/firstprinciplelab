'use strict';

export class StudioError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = this.constructor.name;
    this.code = options.code || 'STUDIO_ERROR';
    this.status = Number(options.status || 500);
    this.details = options.details || null;
    this.cause = options.cause;
  }
}

export class StudioAuthenticationError extends StudioError {
  constructor(message = 'Authentication is required.', options = {}) {
    super(message, { ...options, code: 'STUDIO_AUTHENTICATION_REQUIRED', status: 401 });
  }
}

export class StudioAuthorizationError extends StudioError {
  constructor(message = 'The requested Studio operation is not authorized.', options = {}) {
    super(message, { ...options, code: 'STUDIO_AUTHORIZATION_DENIED', status: 403 });
  }
}

export class StudioNotFoundError extends StudioError {
  constructor(message = 'The requested Studio record was not found.', options = {}) {
    super(message, { ...options, code: 'STUDIO_RECORD_NOT_FOUND', status: 404 });
  }
}

export class StudioConflictError extends StudioError {
  constructor(message = 'The Studio record changed before this operation completed.', options = {}) {
    super(message, { ...options, code: 'STUDIO_CONFLICT', status: 409 });
  }
}

export class StudioValidationError extends StudioError {
  constructor(message = 'The Studio operation is not valid.', options = {}) {
    super(message, { ...options, code: 'STUDIO_VALIDATION_FAILED', status: 422 });
  }
}

export class StudioPersistenceError extends StudioError {
  constructor(message = 'Studio persistence failed.', options = {}) {
    super(message, { ...options, code: 'STUDIO_PERSISTENCE_FAILED', status: 500 });
  }
}

export class ClientIsolationError extends StudioAuthorizationError {
  constructor(message = 'The requested client record is not available.', options = {}) {
    super(message, { ...options, code: 'CLIENT_ISOLATION_DENIED', status: 404 });
  }
}

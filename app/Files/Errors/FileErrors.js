'use strict';

export class FileDomainError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = this.constructor.name;
    this.code = options.code || 'FILE_DOMAIN_ERROR';
    this.status = Number(options.status || 500);
    this.details = options.details || null;
    this.retryable = options.retryable === true;
  }
}

export class FileConfigurationError extends FileDomainError {
  constructor(message, options = {}) {
    super(message, { ...options, code: 'FILE_CONFIGURATION_ERROR', status: 500 });
  }
}
export class FileValidationError extends FileDomainError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'FILE_VALIDATION_ERROR', status: 422 });
  }
}
export class FileAuthenticationError extends FileDomainError {
  constructor(message = 'Authentication is required.', options = {}) {
    super(message, { ...options, code: 'FILE_AUTHENTICATION_REQUIRED', status: 401 });
  }
}
export class FileAuthorizationError extends FileDomainError {
  constructor(message = 'The requested file operation is not authorized.', options = {}) {
    super(message, { ...options, code: 'FILE_AUTHORIZATION_DENIED', status: 403 });
  }
}
export class FileNotFoundError extends FileDomainError {
  constructor(message = 'The requested file was not found.', options = {}) {
    super(message, { ...options, code: 'FILE_NOT_FOUND', status: 404 });
  }
}
export class FileConflictError extends FileDomainError {
  constructor(message = 'The file record changed before the operation completed.', options = {}) {
    super(message, { ...options, code: 'FILE_CONFLICT', status: 409 });
  }
}
export class FilePersistenceError extends FileDomainError {
  constructor(message = 'File persistence failed.', options = {}) {
    super(message, { ...options, code: 'FILE_PERSISTENCE_ERROR', status: 500, retryable: true });
  }
}
export class FileIntegrityError extends FileValidationError {
  constructor(message = 'File integrity verification failed.', options = {}) {
    super(message, { ...options, code: 'FILE_INTEGRITY_FAILED' });
  }
}
export class FileScanError extends FileValidationError {
  constructor(message = 'File security scanning failed.', options = {}) {
    super(message, { ...options, code: 'FILE_SCAN_FAILED' });
  }
}
export class FileTokenError extends FileDomainError {
  constructor(message = 'The file token is invalid or expired.', options = {}) {
    super(message, { ...options, code: 'FILE_TOKEN_INVALID', status: 401 });
  }
}
export class FileLeaseError extends FileConflictError {
  constructor(message = 'The file worker no longer owns this operation.', options = {}) {
    super(message, { ...options, code: 'FILE_WORKER_LEASE_LOST' });
  }
}

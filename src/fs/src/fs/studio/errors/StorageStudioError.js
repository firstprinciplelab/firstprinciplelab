'use strict';

export class StorageStudioError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || new.target.name;
    this.code = options.code || 'STORAGE_STUDIO_ERROR';
    this.status = options.status ?? null;
    this.retryable = options.retryable === true;
    this.details = options.details && typeof options.details === 'object'
      ? Object.freeze({ ...options.details })
      : null;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      status: this.status,
      retryable: this.retryable,
      details: this.details,
    };
  }
}

export class StorageStudioConfigurationError extends StorageStudioError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'STORAGE_STUDIO_CONFIGURATION_ERROR' });
  }
}

export class StorageDefinitionNotFoundError extends StorageStudioError {
  constructor(name, options = {}) {
    super(`Storage asset definition [${name}] was not found.`, {
      ...options,
      code: 'STORAGE_DEFINITION_NOT_FOUND',
      status: 404,
      details: { ...(options.details || {}), name: String(name || '') },
    });
  }
}

export class StorageCollectionNotFoundError extends StorageStudioError {
  constructor(name, options = {}) {
    super(`Storage collection definition [${name}] was not found.`, {
      ...options,
      code: 'STORAGE_COLLECTION_NOT_FOUND',
      status: 404,
      details: { ...(options.details || {}), name: String(name || '') },
    });
  }
}

export class StorageStudioValidationError extends StorageStudioError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'STORAGE_STUDIO_VALIDATION_ERROR', status: options.status ?? 422 });
  }
}

export class StoragePolicyDeniedError extends StorageStudioError {
  constructor(message = 'Storage policy denied the operation.', options = {}) {
    super(message, { ...options, code: options.code || 'STORAGE_POLICY_DENIED', status: options.status ?? 403 });
  }
}

export class StoragePathSecurityError extends StorageStudioError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'STORAGE_PATH_SECURITY_ERROR', status: options.status ?? 400 });
  }
}

export class StorageContentRejectedError extends StorageStudioError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'STORAGE_CONTENT_REJECTED', status: options.status ?? 422 });
  }
}

export class StorageMutationDeniedError extends StorageStudioError {
  constructor(message = 'Storage mutation is disabled by policy.', options = {}) {
    super(message, { ...options, code: options.code || 'STORAGE_MUTATION_DENIED', status: options.status ?? 403 });
  }
}

export class StorageStudioUnsupportedError extends StorageStudioError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'STORAGE_STUDIO_UNSUPPORTED', status: options.status ?? 501 });
  }
}

export class StorageIntegrityError extends StorageStudioError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'STORAGE_INTEGRITY_ERROR', status: options.status ?? 409 });
  }
}

export class StorageUploadStateError extends StorageStudioError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'STORAGE_UPLOAD_STATE_ERROR', status: options.status ?? 409 });
  }
}

export class StorageLimitExceededError extends StorageStudioError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'STORAGE_LIMIT_EXCEEDED', status: options.status ?? 413 });
  }
}

export default StorageStudioError;

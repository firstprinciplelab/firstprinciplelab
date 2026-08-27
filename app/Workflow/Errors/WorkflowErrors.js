'use strict';

export class WorkflowError extends Error {
  constructor(message, options = {}) {
    super(String(message), options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || new.target.name;
    this.code = options.code || 'WORKFLOW_ERROR';
    this.status = Number(options.status) || 500;
    this.details = Object.freeze({ ...(options.details || {}) });
  }
}

export class WorkflowConfigurationError extends WorkflowError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'WORKFLOW_CONFIGURATION_ERROR', status: 500 });
  }
}
export class WorkflowNotFoundError extends WorkflowError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'WORKFLOW_NOT_FOUND', status: 404 });
  }
}
export class WorkflowAuthenticationError extends WorkflowError {
  constructor(message = 'Authentication is required.', options = {}) {
    super(message, { ...options, code: options.code || 'WORKFLOW_AUTHENTICATION_REQUIRED', status: 401 });
  }
}
export class WorkflowAuthorizationError extends WorkflowError {
  constructor(message = 'The workflow action is not authorized.', options = {}) {
    super(message, { ...options, code: options.code || 'WORKFLOW_ACTION_FORBIDDEN', status: 403 });
  }
}
export class WorkflowConflictError extends WorkflowError {
  constructor(message = 'The workflow instance changed before this action completed.', options = {}) {
    super(message, { ...options, code: options.code || 'WORKFLOW_VERSION_CONFLICT', status: 409 });
  }
}
export class WorkflowCsrfError extends WorkflowError {
  constructor(message = 'The workflow request could not be verified.', options = {}) {
    super(message, { ...options, code: options.code || 'WORKFLOW_CSRF_INVALID', status: 419 });
  }
}
export class WorkflowValidationError extends WorkflowError {
  constructor(message = 'The workflow transition requirements were not satisfied.', options = {}) {
    super(message, { ...options, code: options.code || 'WORKFLOW_VALIDATION_FAILED', status: 422 });
  }
}
export class WorkflowPersistenceError extends WorkflowError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'WORKFLOW_PERSISTENCE_ERROR', status: 500 });
  }
}

export function workflowHttpStatus(error) {
  return Number(error?.status) || ({
    WORKFLOW_AUTHENTICATION_REQUIRED: 401,
    WORKFLOW_ACTION_FORBIDDEN: 403,
    WORKFLOW_NOT_FOUND: 404,
    WORKFLOW_VERSION_CONFLICT: 409,
    WORKFLOW_CSRF_INVALID: 419,
    WORKFLOW_VALIDATION_FAILED: 422,
  }[error?.code] || 500);
}

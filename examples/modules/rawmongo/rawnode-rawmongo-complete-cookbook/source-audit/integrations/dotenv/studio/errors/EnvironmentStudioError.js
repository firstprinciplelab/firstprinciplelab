'use strict';

export class EnvironmentStudioError extends Error {
  constructor(message, { code = 'ENVIRONMENT_STUDIO_ERROR', details = null, cause = null } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = this.constructor.name;
    this.code = code;
    this.details = details;
  }
}

export class EnvironmentStudioValidationError extends EnvironmentStudioError {
  constructor(message, details = null) {
    super(message, { code: 'ENVIRONMENT_STUDIO_VALIDATION_ERROR', details });
  }
}

export class EnvironmentStudioPolicyError extends EnvironmentStudioError {
  constructor(message, details = null) {
    super(message, { code: 'ENVIRONMENT_STUDIO_POLICY_ERROR', details });
  }
}

export class EnvironmentStudioNotFoundError extends EnvironmentStudioError {
  constructor(kind, identity) {
    super(`${kind} [${identity}] was not found.`, {
      code: 'ENVIRONMENT_STUDIO_NOT_FOUND',
      details: { kind, identity },
    });
  }
}

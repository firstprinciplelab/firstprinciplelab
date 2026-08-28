'use strict';

export class IdentityError extends Error {
  constructor(message, { code = 'IDENTITY_ERROR', status = 500, details = null } = {}) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export class IdentityConfigurationError extends IdentityError {
  constructor(message, details) { super(message, { code: 'IDENTITY_CONFIGURATION_ERROR', status: 500, details }); }
}
export class AuthenticationRequiredError extends IdentityError {
  constructor(message = 'Authentication is required.') { super(message, { code: 'AUTHENTICATION_REQUIRED', status: 401 }); }
}
export class AuthenticationFailedError extends IdentityError {
  constructor(message = 'The supplied credentials could not be verified.') { super(message, { code: 'AUTHENTICATION_FAILED', status: 401 }); }
}
export class AuthorizationDeniedError extends IdentityError {
  constructor(message = 'This action is not authorized.') { super(message, { code: 'AUTHORIZATION_DENIED', status: 403 }); }
}
export class RecentAuthenticationRequiredError extends IdentityError {
  constructor(message = 'Recent authentication is required for this action.') { super(message, { code: 'RECENT_AUTHENTICATION_REQUIRED', status: 401 }); }
}
export class IdentityConflictError extends IdentityError {
  constructor(message, details) { super(message, { code: 'IDENTITY_CONFLICT', status: 409, details }); }
}
export class IdentityValidationError extends IdentityError {
  constructor(message, details) { super(message, { code: 'IDENTITY_VALIDATION_FAILED', status: 422, details }); }
}
export class GovernanceExceptionRequiredError extends IdentityError {
  constructor(message = 'An explicit owner-governance exception is required.') { super(message, { code: 'GOVERNANCE_EXCEPTION_REQUIRED', status: 403 }); }
}

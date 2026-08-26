'use strict';

export class FrontendStudioError extends Error {
  constructor(message, options = {}) {
    super(String(message), options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || this.constructor.name;
    this.code = options.code || 'FRONTEND_STUDIO_ERROR';
    this.status = options.status || 500;
    this.details = options.details || null;
  }
}
export class FrontendConfigurationError extends FrontendStudioError {
  constructor(message, options = {}) { super(message, { ...options, name: 'FrontendConfigurationError', code: options.code || 'FRONTEND_CONFIGURATION_ERROR', status: 400 }); }
}
export class FrontendDefinitionNotFoundError extends FrontendStudioError {
  constructor(name, options = {}) { super(`Frontend definition [${name}] was not found.`, { ...options, name: 'FrontendDefinitionNotFoundError', code: 'FRONTEND_DEFINITION_NOT_FOUND', status: 404, details: { name, ...(options.details || {}) } }); }
}
export class FrontendGenerationError extends FrontendStudioError {
  constructor(message, options = {}) { super(message, { ...options, name: 'FrontendGenerationError', code: options.code || 'FRONTEND_GENERATION_ERROR', status: 400 }); }
}
export class FrontendManifestError extends FrontendStudioError {
  constructor(message, options = {}) { super(message, { ...options, name: 'FrontendManifestError', code: options.code || 'FRONTEND_MANIFEST_ERROR', status: 400 }); }
}
export class FrontendSecurityError extends FrontendStudioError {
  constructor(message, options = {}) { super(message, { ...options, name: 'FrontendSecurityError', code: options.code || 'FRONTEND_SECURITY_ERROR', status: 403 }); }
}
export default FrontendStudioError;

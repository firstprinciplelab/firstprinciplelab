'use strict';

export class UniversalViewError extends Error {
  constructor(message, options = {}) {
    super(message, { cause: options.cause });
    this.name = options.name || 'UniversalViewError';
    this.code = options.code || 'UNIVERSAL_VIEW_ERROR';
    this.status = Number.isInteger(options.status) ? options.status : 500;
    this.retryable = options.retryable === true;
    this.phase = options.phase || null;
    this.viewName = options.viewName || null;
    this.details = options.details || null;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      status: this.status,
      retryable: this.retryable,
      phase: this.phase,
      viewName: this.viewName,
      details: this.details,
    };
  }
}

export class UniversalViewConfigurationError extends UniversalViewError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'UniversalViewConfigurationError', code: options.code || 'UNIVERSAL_VIEW_CONFIGURATION_ERROR' });
  }
}

export class UniversalViewSerializationError extends UniversalViewError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'UniversalViewSerializationError', code: options.code || 'UNIVERSAL_VIEW_SERIALIZATION_ERROR', status: 422 });
  }
}

export class UniversalViewManifestError extends UniversalViewError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'UniversalViewManifestError', code: options.code || 'UNIVERSAL_VIEW_MANIFEST_ERROR' });
  }
}

export class UniversalViewSecurityError extends UniversalViewError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'UniversalViewSecurityError', code: options.code || 'UNIVERSAL_VIEW_SECURITY_ERROR', status: options.status || 403 });
  }
}

export class UniversalViewCapabilityError extends UniversalViewError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'UniversalViewCapabilityError', code: options.code || 'UNIVERSAL_VIEW_CAPABILITY_ERROR', status: 422 });
  }
}

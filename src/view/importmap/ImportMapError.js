'use strict';

/**
 * Base error for RawNode View import-map failures.
 */
export class ImportMapError extends Error {
  constructor(message, options = {}) {
    super(String(message || 'Import map error'), options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || 'ImportMapError';
    this.code = options.code || 'IMPORTMAP_ERROR';
    this.details = options.details && typeof options.details === 'object'
      ? Object.freeze({ ...options.details })
      : null;
    this.recoverable = options.recoverable === true;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      details: this.details,
      recoverable: this.recoverable,
    };
  }
}

export class ImportMapConfigurationError extends ImportMapError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      name: 'ImportMapConfigurationError',
      code: options.code || 'IMPORTMAP_CONFIGURATION_ERROR',
    });
  }
}

export class ImportMapSecurityError extends ImportMapError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      name: 'ImportMapSecurityError',
      code: options.code || 'IMPORTMAP_SECURITY_ERROR',
    });
  }
}

export class ImportMapResolutionError extends ImportMapError {
  constructor(message, options = {}) {
    super(message, {
      ...options,
      name: 'ImportMapResolutionError',
      code: options.code || 'IMPORTMAP_RESOLUTION_ERROR',
      recoverable: options.recoverable !== false,
    });
  }
}

export default ImportMapError;

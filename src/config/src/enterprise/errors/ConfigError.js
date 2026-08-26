'use strict';

import { normalizeError, safeClone } from '../internal/primitives.js';

export class ConfigError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || new.target.name || 'ConfigError';
    this.code = options.code || 'CONFIG_ERROR';
    this.stage = options.stage || 'runtime';
    this.path = options.path;
    this.source = options.source;
    this.environment = options.environment;
    this.recoverable = options.recoverable === true;
    this.hint = options.hint;
    this.details = options.details === undefined ? undefined : safeClone(options.details);
    if (Error.captureStackTrace) Error.captureStackTrace(this, new.target);
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      stage: this.stage,
      path: this.path,
      source: this.source,
      environment: this.environment,
      recoverable: this.recoverable,
      hint: this.hint,
      details: safeClone(this.details),
      cause: this.cause ? normalizeError(this.cause) : undefined,
    };
  }
}

export class ConfigValidationError extends ConfigError {
  constructor(message = 'Configuration validation failed', options = {}) {
    super(message, { ...options, name: 'ConfigValidationError', code: options.code || 'CONFIG_VALIDATION_FAILED', stage: options.stage || 'validate' });
    this.errors = Array.isArray(options.errors) ? safeClone(options.errors) : [];
  }

  toJSON() { return { ...super.toJSON(), errors: safeClone(this.errors) }; }
}

export class ConfigPolicyError extends ConfigError {
  constructor(message = 'Configuration policy rejected the candidate', options = {}) {
    super(message, { ...options, name: 'ConfigPolicyError', code: options.code || 'CONFIG_POLICY_REJECTED', stage: options.stage || 'policy' });
  }
}

export class ConfigLifecycleError extends ConfigError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'ConfigLifecycleError', code: options.code || 'CONFIG_LIFECYCLE_ERROR', stage: options.stage || 'lifecycle' });
  }
}

export class ConfigSecurityError extends ConfigError {
  constructor(message, options = {}) {
    super(message, { ...options, name: 'ConfigSecurityError', code: options.code || 'CONFIG_SECURITY_ERROR', stage: options.stage || 'security' });
  }
}

export function asConfigError(error, options = {}) {
  if (error instanceof ConfigError) return error;
  return new ConfigError(error?.message || String(error), { ...options, cause: error });
}

export default ConfigError;

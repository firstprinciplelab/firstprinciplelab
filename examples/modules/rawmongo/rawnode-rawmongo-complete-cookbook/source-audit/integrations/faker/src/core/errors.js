'use strict';

export class FakerError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = this.constructor.name;
    this.code = options.code || 'FAKER_ERROR';
    this.path = options.path ?? null;
    this.details = options.details ?? null;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      path: this.path,
      details: this.details,
    };
  }
}

export class FakerConfigurationError extends FakerError {
  constructor(message, options = {}) {
    super(message, { code: 'FAKER_CONFIGURATION_ERROR', ...options });
  }
}

export class FakerSchemaError extends FakerError {
  constructor(message, options = {}) {
    super(message, { code: 'FAKER_SCHEMA_ERROR', ...options });
    this.issues = options.issues || [];
  }

  toJSON() {
    return { ...super.toJSON(), issues: this.issues };
  }
}

export class FakerUniqueError extends FakerError {
  constructor(message, options = {}) {
    super(message, { code: 'FAKER_UNIQUE_EXHAUSTED', ...options });
    this.attempts = options.attempts ?? null;
    this.scope = options.scope ?? null;
  }
}

export class FakerAbortError extends FakerError {
  constructor(message = 'Synthetic data generation was aborted.', options = {}) {
    super(message, { code: 'FAKER_ABORTED', ...options });
  }
}

export class FakerSafetyError extends FakerError {
  constructor(message, options = {}) {
    super(message, { code: 'FAKER_SAFETY_ERROR', ...options });
  }
}

export class FakerFactoryError extends FakerError {
  constructor(message, options = {}) {
    super(message, { code: 'FAKER_FACTORY_ERROR', ...options });
  }
}

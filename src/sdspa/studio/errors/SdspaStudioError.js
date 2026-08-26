'use strict';

export class SdspaStudioError extends Error {
  constructor(message, options = {}) {
    super(String(message || 'RawNode SDSPA Studio error.'), { cause: options.cause });
    this.name = this.constructor.name;
    this.code = options.code || 'SDSPA_STUDIO_ERROR';
    this.details = options.details || null;
    this.retryable = options.retryable === true;
  }
  toJSON() { return { name: this.name, code: this.code, message: this.message, retryable: this.retryable, details: this.details }; }
}
export class SdspaStudioNotFoundError extends SdspaStudioError {
  constructor(kind, value) { super(`${kind} [${value}] was not found.`, { code: 'SDSPA_STUDIO_NOT_FOUND', details: { kind, value } }); }
}
export class SdspaStudioValidationError extends SdspaStudioError {
  constructor(message, issues = []) { super(message, { code: 'SDSPA_STUDIO_VALIDATION_FAILED', details: { issues } }); this.issues = issues; }
}
export class SdspaStudioGenerationError extends SdspaStudioError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'SDSPA_STUDIO_GENERATION_FAILED' }); }
}
export default SdspaStudioError;

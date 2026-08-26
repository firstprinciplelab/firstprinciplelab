'use strict';

export class DataStudioError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = this.constructor.name;
    this.code = options.code || 'DATA_STUDIO_ERROR';
    this.status = options.status || 500;
    this.retryable = options.retryable === true;
    this.details = options.details ? Object.freeze({ ...options.details }) : null;
  }
}
export class DataDefinitionError extends DataStudioError { constructor(message, options = {}) { super(message, { code: 'DATA_DEFINITION_INVALID', status: 422, ...options }); } }
export class DataDefinitionNotFoundError extends DataStudioError { constructor(kind, id) { super(`Data ${kind} definition not found: ${id}`, { code: 'DATA_DEFINITION_NOT_FOUND', status: 404, details: { kind, id } }); } }
export class DataManifestError extends DataStudioError { constructor(message, options = {}) { super(message, { code: 'DATA_MANIFEST_INVALID', status: 422, ...options }); } }
export class DataGenerationError extends DataStudioError { constructor(message, options = {}) { super(message, { code: 'DATA_GENERATION_FAILED', ...options }); } }
export class DataMutationDeniedError extends DataStudioError { constructor(operation, details = {}) { super(`Data Studio mutation denied: ${operation}`, { code: 'DATA_MUTATION_DENIED', status: 403, details: { operation, ...details } }); } }
export class DataSafetyError extends DataStudioError { constructor(message, options = {}) { super(message, { code: 'DATA_SAFETY_VIOLATION', status: 409, ...options }); } }
export default DataStudioError;

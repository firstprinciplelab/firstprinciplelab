'use strict';

export class EditorStudioError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || new.target.name;
    this.code = options.code || 'EDITOR_STUDIO_ERROR';
    this.statusCode = options.statusCode || 500;
    this.retryable = options.retryable === true;
    this.details = options.details || null;
  }
}

export class EditorStudioConfigurationError extends EditorStudioError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'EDITOR_STUDIO_CONFIGURATION_ERROR', statusCode: 500 }); }
}
export class EditorDefinitionNotFoundError extends EditorStudioError {
  constructor(name, options = {}) { super(`Editor definition [${name}] was not found.`, { ...options, code: 'EDITOR_DEFINITION_NOT_FOUND', statusCode: 404, details: { name, ...(options.details || {}) } }); }
}
export class EditorDefinitionConflictError extends EditorStudioError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'EDITOR_DEFINITION_CONFLICT', statusCode: 409 }); }
}
export class EditorStudioValidationError extends EditorStudioError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'EDITOR_STUDIO_VALIDATION_ERROR', statusCode: 422 }); }
}
export class EditorManifestError extends EditorStudioError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'EDITOR_MANIFEST_ERROR', statusCode: 500 }); }
}
export class EditorPublicationError extends EditorStudioError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'EDITOR_PUBLICATION_ERROR', statusCode: options.statusCode || 422 }); }
}
export class EditorCommentError extends EditorStudioError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'EDITOR_COMMENT_ERROR', statusCode: options.statusCode || 422 }); }
}
export class EditorMutationDeniedError extends EditorStudioError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'EDITOR_STUDIO_MUTATION_DENIED', statusCode: 403 }); }
}
export class EditorStudioUnsupportedError extends EditorStudioError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'EDITOR_STUDIO_UNSUPPORTED', statusCode: 501 }); }
}
export class EditorStudioConflictError extends EditorStudioError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'EDITOR_STUDIO_CONFLICT', statusCode: 409 }); }
}

export default EditorStudioError;

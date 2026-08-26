'use strict';

export class CacheStudioError extends Error {
  constructor(message, options = {}) {
    super(String(message || 'RawNode Cache Studio error.'),
      options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || this.constructor.name;
    this.code = options.code || 'CACHE_STUDIO_ERROR';
    this.phase = options.phase || null;
    this.retryable = options.retryable === true;
    this.details = options.details && typeof options.details === 'object'
      ? Object.freeze({ ...options.details })
      : null;
  }
}

export class CacheDefinitionError extends CacheStudioError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'CACHE_STUDIO_DEFINITION_ERROR' });
  }
}

export class CacheDefinitionNotFoundError extends CacheStudioError {
  constructor(id, options = {}) {
    super(`Cache definition [${id}] was not found.`, {
      ...options,
      code: 'CACHE_STUDIO_DEFINITION_NOT_FOUND',
      details: { ...(options.details || {}), id },
    });
  }
}

export class CacheDefinitionCollisionError extends CacheStudioError {
  constructor(key, options = {}) {
    super(`Cache definition collision: ${key}.`, {
      ...options,
      code: 'CACHE_STUDIO_DEFINITION_COLLISION',
      details: { ...(options.details || {}), key },
    });
  }
}

export class CacheGenerationError extends CacheStudioError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'CACHE_STUDIO_GENERATION_ERROR' });
  }
}

export class CacheManifestError extends CacheStudioError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'CACHE_STUDIO_MANIFEST_ERROR' });
  }
}

export class CacheMutationDeniedError extends CacheStudioError {
  constructor(operation, options = {}) {
    super(`Cache Studio mutation [${operation}] is denied${options.reason ? `: ${options.reason}` : '.'}`, {
      ...options,
      code: 'CACHE_STUDIO_MUTATION_DENIED',
      details: {
        ...(options.details || {}),
        operation,
        reason: options.reason || null,
      },
    });
  }
}

export default CacheStudioError;

// Compatibility name used by the registry. Both names intentionally describe
// the same deterministic registration failure.
export { CacheDefinitionCollisionError as CacheDefinitionConflictError };

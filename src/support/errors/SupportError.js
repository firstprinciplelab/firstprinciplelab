'use strict';

/**
 * Stable base error for the RawNode Support Kernel.
 * Details are intentionally structured so protocol layers can render or audit
 * errors without parsing messages.
 */
export class SupportError extends Error {
  constructor(message, options = {}) {
    super(String(message || 'RawNode Support operation failed.'), options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || new.target.name || 'SupportError';
    this.code = options.code || 'SUPPORT_ERROR';
    this.status = Number.isInteger(options.status) ? options.status : 500;
    this.statusCode = this.status;
    this.expose = options.expose === true;
    this.retryable = options.retryable === true;
    this.phase = options.phase || null;
    this.details = options.details && typeof options.details === 'object' ? Object.freeze({ ...options.details }) : Object.freeze({});
    if (options.cause && this.cause === undefined) this.cause = options.cause;
    Error.captureStackTrace?.(this, new.target);
  }

  toJSON(options = {}) {
    const includeStack = options.stack === true;
    const output = {
      name: this.name,
      code: this.code,
      message: this.message,
      status: this.status,
      expose: this.expose,
      retryable: this.retryable,
      phase: this.phase,
      details: this.details,
    };
    if (includeStack && this.stack) output.stack = this.stack;
    if (options.cause === true && this.cause) {
      output.cause = typeof this.cause?.toJSON === 'function'
        ? this.cause.toJSON(options)
        : { name: this.cause?.name || 'Error', code: this.cause?.code || null, message: this.cause?.message || String(this.cause) };
    }
    return output;
  }
}

export class SupportConfigurationError extends SupportError {
  constructor(message, options = {}) { super(message, { ...options, name: 'SupportConfigurationError', code: options.code || 'SUPPORT_CONFIGURATION_ERROR', expose: true }); }
}
export class SupportCompatibilityError extends SupportError {
  constructor(message, options = {}) { super(message, { ...options, name: 'SupportCompatibilityError', code: options.code || 'SUPPORT_COMPATIBILITY_ERROR' }); }
}
export class SupportContextError extends SupportError {
  constructor(message, options = {}) { super(message, { ...options, name: 'SupportContextError', code: options.code || 'SUPPORT_CONTEXT_ERROR' }); }
}
export class FacadeError extends SupportError {
  constructor(message, options = {}) { super(message, { ...options, name: options.name || 'FacadeError', code: options.code || 'SUPPORT_FACADE_ERROR' }); }
}
export class FacadeApplicationUnavailableError extends FacadeError {
  constructor(options = {}) { super('Facade application instance has not been set. Call Facade.setApplication(app) or execute within Facade.runWithApplication(app, callback).', { ...options, name: 'FacadeApplicationUnavailableError', code: 'SUPPORT_FACADE_APPLICATION_UNAVAILABLE' }); }
}
export class FacadeRootNotFoundError extends FacadeError {
  constructor(accessors, options = {}) {
    const list = Array.isArray(accessors) ? accessors : [accessors];
    super(`Facade root was not resolved for accessor${list.length === 1 ? '' : 's'}: ${list.map(String).join(', ')}`, {
      ...options,
      name: 'FacadeRootNotFoundError',
      code: 'SUPPORT_FACADE_ROOT_NOT_FOUND',
      details: { ...(options.details || {}), accessors: list.map(String) },
    });
  }
}
export class FacadeResolutionError extends FacadeError {
  constructor(message, options = {}) { super(message, { ...options, name: 'FacadeResolutionError', code: options.code || 'SUPPORT_FACADE_RESOLUTION_FAILED' }); }
}
export class FacadeContractError extends FacadeError {
  constructor(message, options = {}) { super(message, { ...options, name: 'FacadeContractError', code: options.code || 'SUPPORT_FACADE_CONTRACT_INVALID', expose: true }); }
}
export class FacadeFrozenError extends FacadeError {
  constructor(message = 'Facade registry is frozen.', options = {}) { super(message, { ...options, name: 'FacadeFrozenError', code: 'SUPPORT_FACADE_REGISTRY_FROZEN' }); }
}
export class FacadeFakeError extends FacadeError {
  constructor(message, options = {}) { super(message, { ...options, name: 'FacadeFakeError', code: options.code || 'SUPPORT_FACADE_FAKE_ERROR' }); }
}
export class PipelineError extends SupportError {
  constructor(message, options = {}) { super(message, { ...options, name: options.name || 'PipelineError', code: options.code || 'SUPPORT_PIPELINE_ERROR' }); }
}
export class PipelineResolutionError extends PipelineError {
  constructor(message, options = {}) { super(message, { ...options, name: 'PipelineResolutionError', code: options.code || 'SUPPORT_PIPELINE_RESOLUTION_FAILED' }); }
}
export class PipelineExecutionError extends PipelineError {
  constructor(message, options = {}) { super(message, { ...options, name: 'PipelineExecutionError', code: options.code || 'SUPPORT_PIPELINE_EXECUTION_FAILED' }); }
}
export class PipelineContractError extends PipelineError {
  constructor(message, options = {}) { super(message, { ...options, name: 'PipelineContractError', code: options.code || 'SUPPORT_PIPELINE_CONTRACT_INVALID', expose: true }); }
}
export class PipelineNextError extends PipelineExecutionError {
  constructor(message = 'next() was called more than once.', options = {}) { super(message, { ...options, name: 'PipelineNextError', code: 'SUPPORT_PIPELINE_NEXT_CALLED_MULTIPLE_TIMES' }); }
}
export class PipelineTimeoutError extends PipelineExecutionError {
  constructor(message = 'Pipeline execution timed out.', options = {}) { super(message, { ...options, name: 'PipelineTimeoutError', code: 'SUPPORT_PIPELINE_TIMEOUT', retryable: true, status: 504 }); }
}
export class PipelineAbortedError extends PipelineExecutionError {
  constructor(message = 'Pipeline execution was aborted.', options = {}) { super(message, { ...options, name: 'PipelineAbortedError', code: 'SUPPORT_PIPELINE_ABORTED', retryable: true, status: 499 }); }
}
export class PipelineDepthError extends PipelineContractError {
  constructor(maxDepth, options = {}) { super(`Pipeline stack exceeds ${maxDepth} entries.`, { ...options, name: 'PipelineDepthError', code: 'SUPPORT_PIPELINE_DEPTH_EXCEEDED', details: { ...(options.details || {}), maxDepth } }); }
}
export class LegacyAdapterError extends SupportError {
  constructor(message, options = {}) { super(message, { ...options, name: 'LegacyAdapterError', code: options.code || 'SUPPORT_LEGACY_ADAPTER_ERROR' }); }
}
export class SupportLifecycleError extends SupportError {
  constructor(message, options = {}) { super(message, { ...options, name: 'SupportLifecycleError', code: options.code || 'SUPPORT_LIFECYCLE_ERROR' }); }
}

export function supportError(name, message, options = {}) {
  const constructors = {
    SupportConfigurationError,
    SupportCompatibilityError,
    SupportContextError,
    FacadeError,
    FacadeApplicationUnavailableError,
    FacadeRootNotFoundError,
    FacadeResolutionError,
    FacadeContractError,
    FacadeFrozenError,
    FacadeFakeError,
    PipelineError,
    PipelineResolutionError,
    PipelineExecutionError,
    PipelineContractError,
    PipelineNextError,
    PipelineTimeoutError,
    PipelineAbortedError,
    PipelineDepthError,
    LegacyAdapterError,
    SupportLifecycleError,
  };
  const ErrorClass = constructors[name] || SupportError;
  return new ErrorClass(message, options);
}

export default SupportError;

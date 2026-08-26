'use strict';
export class HelperError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || this.constructor.name || 'HelperError';
    this.code = options.code || 'HELPER_ERROR';
    this.helper = options.helper || null;
    this.owner = options.owner || null;
    this.phase = options.phase || null;
    this.retryable = options.retryable === true;
    this.status = Number.isInteger(options.status) ? options.status : 500;
    this.details = options.details || null;
  }
  toJSON() { return Object.freeze({ name: this.name, code: this.code, message: this.message, helper: this.helper, owner: this.owner, phase: this.phase, retryable: this.retryable, status: this.status, details: this.details }); }
}
export class HelperConfigurationError extends HelperError { constructor(message, options = {}) { super(message, { ...options, code: options.code || 'HELPER_CONFIGURATION_ERROR', status: 500 }); } }
export class HelperCollisionError extends HelperError { constructor(name, options = {}) { super(`Helper '${String(name)}' is already registered.`, { ...options, code: options.code || 'HELPER_COLLISION', helper: String(name), status: 500 }); } }
export class HelperNotFoundError extends HelperError { constructor(name, options = {}) { super(`Helper '${String(name)}' is not registered.`, { ...options, code: options.code || 'HELPER_NOT_FOUND', helper: String(name), status: 500 }); } }
export class HelperContextUnavailableError extends HelperError { constructor(name, options = {}) { super(`Helper '${String(name)}' requires an active RawNode execution context.`, { ...options, code: options.code || 'HELPER_CONTEXT_UNAVAILABLE', helper: String(name), status: 500 }); } }
export class HelperCapabilityUnavailableError extends HelperError { constructor(name, capability, options = {}) { super(`Helper '${String(name)}' requires unavailable capability '${String(capability)}'.`, { ...options, code: options.code || 'HELPER_CAPABILITY_UNAVAILABLE', helper: String(name), details: { ...(options.details || {}), capability }, status: 503, retryable: true }); } }
export class HelperPolicyViolationError extends HelperError { constructor(message, options = {}) { super(message, { ...options, code: options.code || 'HELPER_POLICY_VIOLATION', status: 500 }); } }
export class HelperAsyncContractError extends HelperError { constructor(name, expected, options = {}) { super(`Helper '${String(name)}' violates its declared ${expected ? 'asynchronous' : 'synchronous'} contract.`, { ...options, code: options.code || 'HELPER_ASYNC_CONTRACT', helper: String(name), details: { ...(options.details || {}), expectedAsync: expected }, status: 500 }); } }
export class HelperRegistryFrozenError extends HelperError { constructor(options = {}) { super('RawNode Helper registry is frozen.', { ...options, code: options.code || 'HELPER_REGISTRY_FROZEN', status: 500 }); } }
export class HelperExecutionBudgetError extends HelperError { constructor(message = 'RawNode Helper execution budget was exceeded.', options = {}) { super(message, { ...options, code: options.code || 'HELPER_EXECUTION_BUDGET', status: 503, retryable: true }); } }
export class HelperOperationAbortedError extends HelperError { constructor(message = 'RawNode Helper operation was aborted.', options = {}) { super(message, { ...options, code: options.code || 'HELPER_OPERATION_ABORTED', status: 499, retryable: true }); } }
export class HelperOperationTimeoutError extends HelperError { constructor(message = 'RawNode Helper operation timed out.', options = {}) { super(message, { ...options, code: options.code || 'HELPER_OPERATION_TIMEOUT', status: 504, retryable: true }); } }
export class HelperExposureDeniedError extends HelperError { constructor(name, target, options = {}) { super(`Helper '${String(name)}' cannot be exposed to target '${String(target)}'.`, { ...options, code: options.code || 'HELPER_EXPOSURE_DENIED', helper: String(name), details: { ...(options.details || {}), target }, status: 500 }); } }
export default HelperError;

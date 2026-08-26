'use strict';

export class PaymentStudioError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || new.target.name;
    this.code = options.code || 'PAYMENT_STUDIO_ERROR';
    this.status = options.status ?? null;
    this.retryable = options.retryable === true;
    this.details = options.details || null;
    Error.captureStackTrace?.(this, new.target);
  }
}

export class PaymentStudioConfigurationError extends PaymentStudioError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'PAYMENT_STUDIO_CONFIGURATION_ERROR' }); }
}
export class PaymentDefinitionNotFoundError extends PaymentStudioError {
  constructor(name, options = {}) { super(`Payment definition [${name}] was not found.`, { ...options, code: 'PAYMENT_DEFINITION_NOT_FOUND', details: { ...(options.details || {}), name } }); }
}
export class PaymentDefinitionInvalidError extends PaymentStudioError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'PAYMENT_DEFINITION_INVALID' }); }
}
export class PaymentVariableValidationError extends PaymentStudioError {
  constructor(issues, options = {}) { super('Payment definition variables failed validation.', { ...options, code: 'PAYMENT_VARIABLE_VALIDATION_FAILED', details: { ...(options.details || {}), issues } }); this.issues = issues; }
}
export class PaymentOperationUnsupportedError extends PaymentStudioError {
  constructor(operation, options = {}) {
    super(`Payment operation [${operation}] is not supported by the active manager/provider.`, {
      ...options,
      code: options.code || 'PAYMENT_OPERATION_UNSUPPORTED',
      details: { ...(options.details || {}), operation },
    });
  }
}

export class PaymentOperationDeniedError extends PaymentStudioError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'PAYMENT_OPERATION_DENIED', status: options.status ?? 403 }); }
}
export class PaymentMutationDeniedError extends PaymentOperationDeniedError {
  constructor(message = 'Live payment mutations are disabled.', options = {}) { super(message, { ...options, code: options.code || 'PAYMENT_MUTATION_DENIED' }); }
}
export class PaymentReceiptIntegrityError extends PaymentStudioError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'PAYMENT_RECEIPT_INTEGRITY_FAILED' }); }
}
export class PaymentReceiptInvalidError extends PaymentStudioError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'PAYMENT_RECEIPT_INVALID' }); }
}
export class PaymentReceiptNotFoundError extends PaymentStudioError {
  constructor(id, options = {}) { super(`Payment receipt [${id}] was not found.`, { ...options, code: 'PAYMENT_RECEIPT_NOT_FOUND', details: { ...(options.details || {}), id } }); }
}
export class PaymentPathSecurityError extends PaymentStudioError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'PAYMENT_PATH_SECURITY_ERROR' }); }
}
export class PaymentStoryNotFoundError extends PaymentStudioError {
  constructor(definition, story, options = {}) { super(`Payment story [${definition}:${story}] was not found.`, { ...options, code: 'PAYMENT_STORY_NOT_FOUND', details: { ...(options.details || {}), definition, story } }); }
}
export class PaymentStudioServerError extends PaymentStudioError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'PAYMENT_STUDIO_SERVER_ERROR' }); }
}

export default PaymentStudioError;

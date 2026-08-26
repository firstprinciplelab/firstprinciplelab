'use strict';

import { errorRecord, redact } from '../support/safe.js';

export class MicroserviceError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || new.target.name;
    this.code = options.code || 'MICROSERVICE_ERROR';
    this.status = Number.isInteger(options.status) ? options.status : 500;
    this.retryable = options.retryable === true;
    this.expose = options.expose === true;
    this.delivery = options.delivery || null;
    this.details = options.details || null;
    this.service = options.service || null;
    this.operation = options.operation || null;
    this.endpoint = options.endpoint || null;
  }

  toJSON(options = {}) {
    const production = options.production !== false;
    return {
      name: this.name,
      code: this.code,
      status: this.status,
      message: this.expose || !production ? this.message : 'Microservice operation failed.',
      retryable: this.retryable,
      delivery: this.delivery,
      service: this.service,
      operation: this.operation,
      endpoint: this.endpoint,
      ...(!production && this.details ? { details: redact(this.details) } : {}),
      ...(options.includeCause && this.cause ? { cause: errorRecord(this.cause) } : {}),
    };
  }
}

export class MicroserviceConfigurationError extends MicroserviceError {
  constructor(message, options = {}) { super(message, { status: 500, expose: true, ...options, code: options.code || 'MICROSERVICE_CONFIGURATION_ERROR' }); }
}
export class ServiceNotFoundError extends MicroserviceError {
  constructor(service, options = {}) { super(`Microservice '${service}' was not found.`, { status: 503, retryable: true, expose: true, service, ...options, code: options.code || 'MICROSERVICE_NOT_FOUND' }); }
}
export class OperationNotFoundError extends MicroserviceError {
  constructor(service, operation, options = {}) { super(`Operation '${service}.${operation}' was not found.`, { status: 404, expose: true, service, operation, ...options, code: options.code || 'MICROSERVICE_OPERATION_NOT_FOUND' }); }
}
export class ContractViolationError extends MicroserviceError {
  constructor(message, options = {}) { super(message, { status: 422, expose: true, ...options, code: options.code || 'MICROSERVICE_CONTRACT_VIOLATION' }); }
}
export class DiscoveryError extends MicroserviceError {
  constructor(message, options = {}) { super(message, { status: 503, retryable: true, ...options, code: options.code || 'MICROSERVICE_DISCOVERY_ERROR' }); }
}
export class TransportError extends MicroserviceError {
  constructor(message, options = {}) { super(message, { status: 503, retryable: true, ...options, code: options.code || 'MICROSERVICE_TRANSPORT_ERROR' }); }
}
export class DeadlineExceededError extends MicroserviceError {
  constructor(message = 'Microservice deadline exceeded.', options = {}) { super(message, { status: 504, retryable: true, expose: true, ...options, code: options.code || 'MICROSERVICE_DEADLINE_EXCEEDED' }); }
}
export class CircuitOpenError extends MicroserviceError {
  constructor(message = 'Microservice circuit is open.', options = {}) { super(message, { status: 503, retryable: true, expose: true, ...options, code: options.code || 'MICROSERVICE_CIRCUIT_OPEN' }); }
}
export class BulkheadRejectedError extends MicroserviceError {
  constructor(message = 'Microservice bulkhead rejected the operation.', options = {}) { super(message, { status: 429, retryable: true, expose: true, ...options, code: options.code || 'MICROSERVICE_BULKHEAD_REJECTED' }); }
}
export class IdempotencyConflictError extends MicroserviceError {
  constructor(message = 'Idempotency key conflicts with an existing operation.', options = {}) { super(message, { status: 409, expose: true, ...options, code: options.code || 'MICROSERVICE_IDEMPOTENCY_CONFLICT' }); }
}
export class SignatureVerificationError extends MicroserviceError {
  constructor(message = 'Microservice envelope signature verification failed.', options = {}) { super(message, { status: 401, expose: true, ...options, code: options.code || 'MICROSERVICE_SIGNATURE_INVALID' }); }
}
export class AuthorizationError extends MicroserviceError {
  constructor(message = 'Microservice operation is not authorized.', options = {}) { super(message, { status: 403, expose: true, ...options, code: options.code || 'MICROSERVICE_AUTHORIZATION_DENIED' }); }
}
export class DeliveryUncertainError extends MicroserviceError {
  constructor(message = 'The operation may have executed, but its outcome is unknown.', options = {}) { super(message, { status: 503, retryable: false, expose: true, delivery: 'outcomeUnknown', ...options, code: options.code || 'MICROSERVICE_OUTCOME_UNKNOWN' }); }
}

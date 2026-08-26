'use strict';

/**
 * Base error for every stable RawNode Payment failure.
 * All public errors expose a machine-readable code and a JSON-safe payload.
 */
export class PaymentError extends Error {
  constructor(message = 'Payment operation failed.', options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || new.target.name || 'PaymentError';
    this.code = options.code || 'PAYMENT_ERROR';
    this.status = Number.isInteger(options.status) ? options.status : 500;
    this.retryable = options.retryable === true;
    this.ambiguous = options.ambiguous === true;
    this.provider = options.provider || null;
    this.operation = options.operation || null;
    this.requestId = options.requestId || options.providerRequestId || null;
    this.details = options.details || null;
    Error.captureStackTrace?.(this, new.target);
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      status: this.status,
      retryable: this.retryable,
      ambiguous: this.ambiguous,
      provider: this.provider,
      operation: this.operation,
      requestId: this.requestId,
      details: this.details,
    };
  }
}

export class PaymentConfigurationError extends PaymentError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'PAYMENT_CONFIGURATION_ERROR', status: 500 });
  }
}

export class PaymentValidationError extends PaymentError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'PAYMENT_VALIDATION_ERROR', status: options.status || 422 });
    this.issues = Array.isArray(options.issues) ? options.issues : [];
  }
  toJSON() { return { ...super.toJSON(), issues: this.issues }; }
}

export class PaymentPersistenceError extends PaymentError {
  constructor(message = 'Payment state could not be persisted.', options = {}) {
    super(message, {
      ...options,
      code: options.code || 'PAYMENT_PERSISTENCE_ERROR',
      status: options.status || 500,
      ambiguous: options.ambiguous === true,
    });
  }
}

export class PaymentSecurityError extends PaymentError {
  constructor(message = 'Payment security policy rejected the operation.', options = {}) {
    super(message, { ...options, code: options.code || 'PAYMENT_SECURITY_ERROR', status: options.status || 400 });
  }
}

export class ProviderError extends PaymentError {
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code || 'PAYMENT_PROVIDER_ERROR', status: options.status || 502 });
    this.providerStatus = options.providerStatus ?? null;
    this.providerCode = options.providerCode ?? null;
    this.declineCode = options.declineCode ?? null;
    this.rawType = options.rawType ?? options.providerType ?? null;
    this.retryAfterMs = options.retryAfterMs ?? options.details?.retryAfterMs ?? null;
  }
  toJSON() {
    return {
      ...super.toJSON(),
      providerStatus: this.providerStatus,
      providerCode: this.providerCode,
      declineCode: this.declineCode,
      rawType: this.rawType,
      retryAfterMs: this.retryAfterMs,
    };
  }
}

export class ProviderUnavailableError extends ProviderError {
  constructor(message = 'Payment provider is unavailable.', options = {}) {
    super(message, { ...options, code: 'PAYMENT_PROVIDER_UNAVAILABLE', status: 503, retryable: true });
  }
}

export class ProviderTimeoutError extends ProviderError {
  constructor(message = 'Payment provider request timed out.', options = {}) {
    super(message, {
      ...options,
      code: 'PAYMENT_PROVIDER_TIMEOUT',
      status: 504,
      retryable: true,
      ambiguous: options.ambiguous !== false,
    });
  }
}

export class ProviderRateLimitError extends ProviderError {
  constructor(message = 'Payment provider rate limit exceeded.', options = {}) {
    super(message, { ...options, code: 'PAYMENT_PROVIDER_RATE_LIMITED', status: 429, retryable: true });
  }
}

export class ProviderCapabilityError extends PaymentError {
  constructor(provider, capability, options = {}) {
    super(`Payment provider [${provider}] does not support capability [${capability}].`, {
      ...options,
      code: 'PAYMENT_CAPABILITY_UNSUPPORTED',
      status: 400,
      provider,
      details: { ...(options.details || {}), capability },
    });
  }
}

export class IdempotencyRequiredError extends PaymentError {
  constructor(message = 'An idempotency key is required for this payment operation.', options = {}) {
    super(message, { ...options, code: 'PAYMENT_IDEMPOTENCY_REQUIRED', status: 400 });
  }
}

export class IdempotencyConflictError extends PaymentError {
  constructor(message = 'The idempotency key was already used with different request data.', options = {}) {
    super(message, { ...options, code: 'PAYMENT_IDEMPOTENCY_CONFLICT', status: 409 });
  }
}

export class IdempotencyInProgressError extends PaymentError {
  constructor(message = 'An operation with this idempotency key is still in progress.', options = {}) {
    super(message, { ...options, code: 'PAYMENT_IDEMPOTENCY_IN_PROGRESS', status: 409, retryable: true });
  }
}

export class IdempotencyWaitTimeoutError extends PaymentError {
  constructor(message = 'Timed out waiting for the in-progress idempotent operation.', options = {}) {
    super(message, { ...options, code: 'PAYMENT_IDEMPOTENCY_WAIT_TIMEOUT', status: 409, retryable: true });
  }
}

export class WebhookSignatureError extends PaymentError {
  constructor(message = 'Webhook signature validation failed.', options = {}) {
    super(message, { ...options, code: options.code || 'PAYMENT_WEBHOOK_SIGNATURE_INVALID', status: 400 });
  }
}

export class WebhookReplayError extends PaymentError {
  constructor(message = 'Webhook event has already been processed.', options = {}) {
    super(message, { ...options, code: 'PAYMENT_WEBHOOK_REPLAYED', status: 409 });
  }
}

export class QueueOverloadedError extends PaymentError {
  constructor(message = 'Payment queue is at capacity.', options = {}) {
    super(message, { ...options, code: options.code || 'PAYMENT_QUEUE_OVERLOADED', status: 503, retryable: true });
  }
}

export class QueueTimeoutError extends PaymentError {
  constructor(message = 'Payment queue deadline expired.', options = {}) {
    super(message, { ...options, code: 'PAYMENT_QUEUE_TIMEOUT', status: 504, retryable: true });
  }
}

export class CircuitOpenError extends PaymentError {
  constructor(message = 'Payment provider circuit is open.', options = {}) {
    super(message, { ...options, code: 'PAYMENT_CIRCUIT_OPEN', status: 503, retryable: true });
  }
}

export class PaymentStateConflictError extends PaymentError {
  constructor(message = 'The requested payment state transition is not allowed.', options = {}) {
    super(message, { ...options, code: 'PAYMENT_STATE_CONFLICT', status: 409 });
  }
}

export class PaymentAbortError extends PaymentError {
  constructor(message = 'Payment operation was aborted.', options = {}) {
    super(message, { ...options, code: options.code || 'PAYMENT_ABORTED', status: options.status || 499, retryable: false });
  }
}

export function asPaymentError(error, options = {}) {
  if (error instanceof PaymentError) return error;
  const code = error?.code || options.code || 'PAYMENT_ERROR';
  const networkRetryable = ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EAI_AGAIN', 'ENETUNREACH', 'EPIPE'].includes(code);
  return new PaymentError(error?.message || String(error), {
    ...options,
    cause: error instanceof Error ? error : undefined,
    code,
    retryable: error?.retryable === true || networkRetryable,
    ambiguous: error?.ambiguous === true || networkRetryable,
  });
}

export const normalizePaymentError = asPaymentError;

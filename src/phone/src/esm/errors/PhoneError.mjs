
'use strict';

export class PhoneError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || new.target.name || 'PhoneError';
    this.code = options.code || 'PHONE_ERROR';
    this.status = options.status || 500;
    this.retryable = options.retryable === true;
    this.ambiguous = options.ambiguous === true;
    this.provider = options.provider || null;
    this.providerCode = options.providerCode || null;
    this.requestId = options.requestId || null;
    this.retryAfterMs = Number.isFinite(options.retryAfterMs) ? options.retryAfterMs : null;
    this.details = options.details || null;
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
      providerCode: this.providerCode,
      requestId: this.requestId,
      retryAfterMs: this.retryAfterMs,
      details: this.details,
    };
  }
}

export class PhoneConfigurationError extends PhoneError {
  constructor(message, options = {}) { super(message, { ...options, name: 'PhoneConfigurationError', code: options.code || 'PHONE_CONFIGURATION_ERROR', status: 500 }); }
}
export class PhoneValidationError extends PhoneError {
  constructor(message, options = {}) { super(message, { ...options, name: 'PhoneValidationError', code: options.code || 'PHONE_VALIDATION_ERROR', status: 422 }); }
}
export class ProviderError extends PhoneError {
  constructor(message, options = {}) { super(message, { ...options, name: 'ProviderError', code: options.code || 'PHONE_PROVIDER_ERROR', status: options.status || 502 }); }
}
export class RateLimitError extends PhoneError {
  constructor(message = 'Phone rate limit exceeded', options = {}) { super(message, { ...options, name: 'RateLimitError', code: options.code || 'PHONE_RATE_LIMITED', status: 429, retryable: true }); }
}
export class CircuitOpenError extends PhoneError {
  constructor(provider, options = {}) { super(`Circuit is open for provider "${provider}"`, { ...options, name: 'CircuitOpenError', code: 'PHONE_CIRCUIT_OPEN', status: 503, retryable: true, provider }); }
}
export class BulkheadRejectedError extends PhoneError {
  constructor(provider, options = {}) { super(`Provider "${provider}" concurrency queue is full`, { ...options, name: 'BulkheadRejectedError', code: 'PHONE_BULKHEAD_REJECTED', status: 503, retryable: true, provider }); }
}
export class DeliveryTimeoutError extends PhoneError {
  constructor(message = 'Phone delivery deadline exceeded', options = {}) { super(message, { ...options, name: 'DeliveryTimeoutError', code: 'PHONE_DELIVERY_TIMEOUT', status: 504, retryable: true }); }
}
export class AmbiguousDeliveryError extends PhoneError {
  constructor(message = 'Provider delivery outcome is ambiguous', options = {}) { super(message, { ...options, name: 'AmbiguousDeliveryError', code: 'PHONE_AMBIGUOUS_DELIVERY', status: 502, ambiguous: true }); }
}
export class AllProvidersFailedError extends PhoneError {
  constructor(attempts = [], options = {}) {
    super(options.message || 'All configured phone providers failed', {
      ...options,
      name: 'AllProvidersFailedError',
      code: 'PHONE_ALL_PROVIDERS_FAILED',
      status: 502,
      retryable: attempts.some((attempt) => attempt.retryable === true),
      ambiguous: attempts.some((attempt) => attempt.ambiguous === true),
      details: { attempts },
    });
    this.attempts = attempts;
  }
}
export class QueueFullError extends PhoneError {
  constructor(message = 'Phone queue capacity exceeded', options = {}) { super(message, { ...options, name: 'QueueFullError', code: 'PHONE_QUEUE_FULL', status: 503, retryable: true }); }
}
export class SuppressedRecipientError extends PhoneError {
  constructor(recipient, options = {}) { super('Recipient is suppressed from phone delivery', { ...options, name: 'SuppressedRecipientError', code: 'PHONE_RECIPIENT_SUPPRESSED', status: 422, details: { recipient } }); }
}
export class TenantQuotaExceededError extends PhoneError {
  constructor(tenantId, options = {}) { super('Phone tenant quota exceeded', { ...options, name: 'TenantQuotaExceededError', code: 'PHONE_TENANT_QUOTA_EXCEEDED', status: 429, retryable: true, details: { tenantId, ...(options.details || {}) } }); }
}
export class WebhookVerificationError extends PhoneError {
  constructor(message = 'Phone webhook signature verification failed', options = {}) { super(message, { ...options, name: 'WebhookVerificationError', code: 'PHONE_WEBHOOK_INVALID', status: 401 }); }
}
export class VerificationError extends PhoneError {
  constructor(message, options = {}) { super(message, { ...options, name: 'VerificationError', code: options.code || 'PHONE_VERIFICATION_ERROR', status: options.status || 422 }); }
}

export function serializeError(error, options = {}) {
  if (!error) return null;
  const includeStack = options.includeStack === true;
  const json = typeof error.toJSON === 'function' ? error.toJSON() : {
    name: error.name || 'Error',
    code: error.code || 'ERROR',
    message: error.message || String(error),
  };
  if (includeStack && error.stack) json.stack = error.stack;
  return json;
}

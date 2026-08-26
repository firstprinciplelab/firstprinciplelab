'use strict';

export class PhoneError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || new.target.name || 'PhoneError';
    this.code = options.code || 'PHONE_ERROR';
    this.status = Number(options.status || 500);
    this.retryable = options.retryable === true;
    this.ambiguous = options.ambiguous === true;
    this.provider = options.provider || null;
    this.details = options.details || null;
    this.safe = options.safe !== false;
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
      details: this.details,
    };
  }
}

export class PhoneConfigurationError extends PhoneError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'PHONE_CONFIGURATION_ERROR', status: 500 }); }
}
export class PhoneValidationError extends PhoneError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'PHONE_VALIDATION_ERROR', status: 422 }); }
}
export class ProviderError extends PhoneError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'PHONE_PROVIDER_ERROR', status: options.status || 502 }); }
}
export class RateLimitError extends PhoneError {
  constructor(message = 'Phone delivery rate limit exceeded', options = {}) { super(message, { ...options, code: options.code || 'PHONE_RATE_LIMITED', status: 429, retryable: options.retryable !== false }); }
}
export class CircuitOpenError extends PhoneError {
  constructor(provider, options = {}) { super(`Phone provider circuit is open: ${provider}`, { ...options, code: 'PHONE_CIRCUIT_OPEN', status: 503, retryable: true, provider }); }
}
export class DeliveryTimeoutError extends PhoneError {
  constructor(message = 'Phone delivery deadline exceeded', options = {}) { super(message, { ...options, code: 'PHONE_DELIVERY_TIMEOUT', status: 504, retryable: true }); }
}
export class AmbiguousDeliveryError extends PhoneError {
  constructor(message = 'The provider may have accepted the message, so automatic retry was stopped', options = {}) { super(message, { ...options, code: 'PHONE_AMBIGUOUS_DELIVERY', status: 502, retryable: false, ambiguous: true }); }
}
export class AllProvidersFailedError extends PhoneError {
  constructor(attempts = [], options = {}) {
    super(options.message || 'All configured phone providers failed', {
      ...options,
      code: 'PHONE_ALL_PROVIDERS_FAILED',
      status: 502,
      retryable: attempts.some((attempt) => attempt.retryable),
      details: { ...(options.details || {}), attempts },
    });
    this.attempts = attempts;
  }
}
export class WebhookVerificationError extends PhoneError {
  constructor(message = 'Phone webhook signature verification failed', options = {}) { super(message, { ...options, code: 'PHONE_WEBHOOK_VERIFICATION_FAILED', status: 401 }); }
}
export class SuppressedDestinationError extends PhoneError {
  constructor(destination, options = {}) { super('Phone delivery is suppressed for this destination', { ...options, code: 'PHONE_DESTINATION_SUPPRESSED', status: 422, details: { destination } }); }
}
export class QueueOverflowError extends PhoneError {
  constructor(message = 'Phone queue capacity exceeded', options = {}) { super(message, { ...options, code: 'PHONE_QUEUE_OVERFLOW', status: 503, retryable: true }); }
}
export class VerificationError extends PhoneError {
  constructor(message, options = {}) { super(message, { ...options, code: options.code || 'PHONE_VERIFICATION_ERROR', status: options.status || 422 }); }
}

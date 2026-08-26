"use strict";

const { PhoneValidationError, PhoneConfigurationError, ProviderError, AmbiguousDeliveryError, DeliveryTimeoutError, CircuitOpenError, BulkheadRejectedError, RateLimitError } = require('../errors/index.cjs');

const TRANSIENT_CODES = new Set(['ECONNRESET', 'ECONNREFUSED', 'EPIPE', 'ENETUNREACH', 'EHOSTUNREACH', 'EAI_AGAIN', 'ETIMEDOUT', 'PHONE_TRANSPORT_ERROR', 'PHONE_DELIVERY_TIMEOUT', 'PHONE_CIRCUIT_OPEN', 'PHONE_BULKHEAD_REJECTED', 'PHONE_RATE_LIMITED']);

class ErrorClassifier {
  classify(error) {
    if (!error) return { classification: 'unknown', retryable: false, ambiguous: false };
    if (error instanceof PhoneValidationError || error instanceof PhoneConfigurationError) return { classification: 'permanent', retryable: false, ambiguous: false };
    if (error instanceof AmbiguousDeliveryError || error.ambiguous === true) return { classification: 'ambiguous', retryable: false, ambiguous: true };
    if (error instanceof CircuitOpenError || error instanceof BulkheadRejectedError || error instanceof RateLimitError || error instanceof DeliveryTimeoutError) return { classification: 'transient', retryable: true, ambiguous: error.ambiguous === true };
    if (error instanceof ProviderError) {
      if (error.status === 429) return { classification: 'rate_limited', retryable: true, ambiguous: error.ambiguous === true };
      if (error.status >= 500) return { classification: 'provider_unavailable', retryable: true, ambiguous: error.ambiguous === true };
      return { classification: error.retryable ? 'transient' : 'permanent', retryable: error.retryable === true, ambiguous: error.ambiguous === true };
    }
    if (TRANSIENT_CODES.has(error.code)) return { classification: 'transient', retryable: true, ambiguous: error.ambiguous === true };
    return { classification: error.retryable ? 'transient' : 'unknown', retryable: error.retryable === true, ambiguous: error.ambiguous === true };
  }
}

module.exports = { ErrorClassifier };

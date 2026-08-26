'use strict';

import { PhoneConfigurationError, PhoneValidationError, SuppressedDestinationError, ProviderError } from '../errors/index.mjs';

const PERMANENT_CODES = new Set(['EINVAL', 'ERR_INVALID_ARG_TYPE', 'PHONE_PROVIDER_REJECTED', 'PHONE_DESTINATION_INVALID', 'PHONE_DESTINATION_E164_REQUIRED']);
const TRANSIENT_CODES = new Set(['ECONNRESET', 'ECONNREFUSED', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT']);

export class ErrorClassifier {
  constructor(options = {}) { this.mode = options.mode || 'safe'; }
  classify(error) {
    if (error instanceof PhoneConfigurationError || error instanceof PhoneValidationError || error instanceof SuppressedDestinationError) return { kind: 'permanent', retryable: false, ambiguous: false };
    if (error?.ambiguous === true) return { kind: 'ambiguous', retryable: false, ambiguous: true };
    if (typeof error?.retryable === 'boolean') return { kind: error.retryable ? 'transient' : 'permanent', retryable: error.retryable, ambiguous: false, retryAfterMs: this.retryAfter(error) };
    if (this.mode === 'legacy') return { kind: 'transient', retryable: true, ambiguous: false, retryAfterMs: this.retryAfter(error) };
    const status = Number(error?.status || error?.statusCode || error?.details?.statusCode || 0);
    if (status === 408 || status === 425 || status === 429 || status >= 500) return { kind: 'transient', retryable: true, ambiguous: false, retryAfterMs: this.retryAfter(error) };
    if (status >= 400 && status < 500) return { kind: 'permanent', retryable: false, ambiguous: false };
    if (PERMANENT_CODES.has(error?.code)) return { kind: 'permanent', retryable: false, ambiguous: false };
    if (TRANSIENT_CODES.has(error?.code)) return { kind: 'transient', retryable: true, ambiguous: false };
    if (error instanceof ProviderError) return { kind: 'transient', retryable: true, ambiguous: false };
    return { kind: 'unknown', retryable: false, ambiguous: false };
  }
  retryAfter(error) {
    const value = error?.retryAfterMs ?? error?.details?.retryAfterMs ?? error?.details?.retryAfter;
    if (value == null) return null;
    const number = Number(value);
    return Number.isFinite(number) ? (number < 1000 ? number * 1000 : number) : null;
  }
}

export default ErrorClassifier;

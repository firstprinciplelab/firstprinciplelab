'use strict';

const RETRYABLE_CODES = new Set([
  'ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH',
  'EHOSTUNREACH', 'EPIPE', 'UND_ERR_CONNECT_TIMEOUT', 'PAYMENT_PROVIDER_TIMEOUT',
  'PAYMENT_PROVIDER_RATE_LIMITED', 'PAYMENT_PROVIDER_UNAVAILABLE',
]);

export class FailureClassifier {
  classify(error) {
    const status = Number(error?.statusCode || error?.status || 0);
    const code = error?.code || error?.providerCode || null;
    const retryable = error?.retryable === true
      || RETRYABLE_CODES.has(code)
      || status === 408
      || status === 409
      || status === 425
      || status === 429
      || status >= 500;
    const ambiguous = error?.ambiguous === true
      || ['ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'PAYMENT_PROVIDER_TIMEOUT'].includes(code);
    const retryAfterMs = parseRetryAfter(error?.retryAfterMs ?? error?.headers?.['retry-after']);
    return { retryable, ambiguous, retryAfterMs, status, code };
  }
}

function parseRetryAfter(value) {
  if (value == null) return 0;
  const numeric = Number(value);
  if (Number.isFinite(numeric)) return numeric > 1_000 ? numeric : numeric * 1_000;
  const date = Date.parse(String(value));
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : 0;
}

export default FailureClassifier;

'use strict';

import { ProviderRateLimitError, ProviderTimeoutError } from '../errors/PaymentError.mjs';
import { abortError, sleep } from '../support/stable.mjs';
import { isPaymentWriteOperation } from '../contracts/operations.mjs';

export const isWriteOperation = isPaymentWriteOperation;

export function defaultRetryClassifier(error) {
  if (!error) return false;
  if (error.retryable === true || error instanceof ProviderTimeoutError || error instanceof ProviderRateLimitError) return true;
  if (['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EAI_AGAIN', 'ENETUNREACH', 'EPIPE'].includes(error.code)) return true;
  const status = error.providerStatus ?? error.statusCode ?? error.status;
  return status === 408 || status === 409 || status === 425 || status === 429 || (status >= 500 && status <= 599);
}

export class RetryPolicy {
  constructor(options = {}) {
    this.maxRetries = Number.isInteger(options.maxRetries) ? Math.max(0, options.maxRetries) : 2;
    this.baseDelayMs = Number.isFinite(options.baseDelayMs) ? Math.max(1, options.baseDelayMs) : 100;
    this.maxDelayMs = Number.isFinite(options.maxDelayMs) ? Math.max(this.baseDelayMs, options.maxDelayMs) : 5_000;
    this.jitter = Number.isFinite(options.jitter) ? Math.max(0, Math.min(1, options.jitter)) : 0.2;
    this.classifier = options.classifier || defaultRetryClassifier;
    this.random = options.random || Math.random;
  }

  async execute(callback, context = {}) {
    const write = context.write ?? isPaymentWriteOperation(context.operation);
    const retrySafe = !write || context.idempotent === true || Boolean(context.idempotencyKey);
    const configuredAttempts = Number.isInteger(context.maxAttempts) && context.maxAttempts > 0
      ? context.maxAttempts
      : this.maxRetries + 1;
    const maxAttempts = retrySafe ? configuredAttempts : 1;
    let lastError;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (context.signal?.aborted) throw context.signal.reason || abortError();
      try {
        return { value: await callback({ attempt, maxAttempts }), attempts: attempt };
      } catch (error) {
        lastError = error;
        const ambiguitySafe = error?.ambiguous !== true
          || Boolean(context.idempotencyKey)
          || context.allowAmbiguousRetry === true;
        const retryable = attempt < maxAttempts
          && retrySafe
          && ambiguitySafe
          && this.classifier(error, context);

        await context.onAttempt?.({ attempt, maxAttempts, error, retryable });
        if (!retryable) throw error;

        const providerDelay = Number(error?.retryAfterMs ?? error?.details?.retryAfterMs);
        const exponential = Math.min(this.maxDelayMs, this.baseDelayMs * (2 ** (attempt - 1)));
        const base = Number.isFinite(providerDelay) ? Math.max(0, providerDelay) : exponential;
        const jitter = Math.floor(base * this.jitter * this.random());
        await sleep(Math.min(this.maxDelayMs, base + jitter), context.signal);
      }
    }

    throw lastError;
  }
}

export default RetryPolicy;

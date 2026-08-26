"use strict";

const { sleep, clamp, safeError, throwIfAborted } = require('../support/utilities.cjs');

class RetryPolicy {
  constructor(options = {}, dependencies = {}) {
    this.options = {
      attempts: 3,
      baseDelayMs: 500,
      maxDelayMs: 30_000,
      factor: 2,
      jitter: 0.2,
      retryAmbiguous: false,
      ...options,
    };
    this.classifier = dependencies.classifier;
    this.metrics = dependencies.metrics;
    this.logger = dependencies.logger;
    this.random = dependencies.random || Math.random;
  }

  async execute(fn, context = {}) {
    const attempts = Math.max(1, Number(context.attempts || this.options.attempts));
    const history = [];
    for (let attempt = 1; attempt <= attempts; attempt++) {
      throwIfAborted(context.signal);
      const started = Date.now();
      try {
        const value = await fn({ attempt, signal: context.signal });
        history.push({ provider: context.provider, attempt, ok: true, durationMs: Date.now() - started });
        return { value, history };
      } catch (error) {
        const classified = this.classifier.classify(error);
        history.push({ provider: context.provider, attempt, ok: false, durationMs: Date.now() - started, ...classified, error: safeError(error) });
        const canRetryAmbiguous = classified.ambiguous && (context.allowAmbiguousRetry === true || this.options.retryAmbiguous === true) && context.providerSupportsIdempotency === true;
        const shouldRetry = attempt < attempts && (classified.retryable || canRetryAmbiguous) && (!classified.ambiguous || canRetryAmbiguous);
        if (!shouldRetry) {
          error.attemptHistory = history;
          throw error;
        }
        const delayMs = this._delay(attempt, error);
        this.metrics?.recordRetry?.(context.provider);
        this.logger?.warn?.('Phone provider attempt failed; retrying.', { provider: context.provider, attempt, delayMs, code: error.code });
        await sleep(delayMs, context.signal);
      }
    }
    throw new Error('Retry policy exhausted unexpectedly.');
  }

  _delay(attempt, error) {
    const hinted = Number(error?.retryAfterMs || error?.details?.retryAfterMs || 0);
    if (Number.isFinite(hinted) && hinted > 0) return clamp(hinted, 0, this.options.maxDelayMs);
    const base = Number(this.options.baseDelayMs) * Math.pow(Number(this.options.factor), Math.max(0, attempt - 1));
    const jitter = clamp(Number(this.options.jitter), 0, 1);
    const randomized = base * (1 - jitter + (2 * jitter * this.random()));
    return Math.max(0, Math.round(Math.min(Number(this.options.maxDelayMs), randomized)));
  }
}

module.exports = { RetryPolicy };

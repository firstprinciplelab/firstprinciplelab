
'use strict';

import { performance } from 'node:perf_hooks';
import { AllProvidersFailedError, AmbiguousDeliveryError, serializeError } from '../errors/PhoneError.mjs';
import { PHONE_EVENTS } from '../events/PhoneEvents.mjs';
import { throwIfAborted } from '../support/utilities.mjs';

export class DeliveryPipeline {
  constructor(options = {}) {
    Object.assign(this, options);
  }

  async deliver(message, context = {}) {
    const started = performance.now();
    const attempts = [];
    const providerNames = this.router.select(message);
    this.metrics.recordLogicalSend();
    await this.events.dispatch(PHONE_EVENTS.SENDING, { message, providers: providerNames });
    let lastError = null;

    for (let providerIndex = 0; providerIndex < providerNames.length; providerIndex++) {
      const providerName = providerNames[providerIndex];
      const provider = this.registry.get(providerName);
      let previousDelay = this.retryPolicy.delay;
      const providerStarted = performance.now();
      let providerError = null;

      for (let attempt = 1; attempt <= this.retryPolicy.attempts; attempt++) {
        throwIfAborted(context.signal);
        const attemptStarted = performance.now();
        this.metrics.recordAttempt(providerName);
        try {
          this.circuitBreaker.before(providerName);
          await this.rateLimiter.acquire({
            provider: providerName,
            tenant: message.tenantId,
            sender: message.from || provider.config?.fromNumber,
            recipient: message.to[0],
          }, { signal: context.signal });
          const result = await this.bulkhead.run(providerName, () => provider.send(message, {
            ...context,
            attempt,
            timeoutMs: context.timeoutMs || this.timeoutMs,
          }), { signal: context.signal });
          const durationMs = performance.now() - attemptStarted;
          this.circuitBreaker.success(providerName);
          this.router.record(providerName, true, durationMs, message);
          attempts.push({ provider: providerName, attempt, success: true, durationMs });
          const completedResult = typeof result.with === 'function' ? result.with({ attempts: [...attempts] }) : result;
          this.metrics.recordSuccess(performance.now() - started, providerName);
          this.metrics.event('accepted', { messageId: message.id, provider: providerName, attempts: attempts.length });
          await this.events.dispatch(PHONE_EVENTS.ACCEPTED, { message, result: completedResult });
          await this.hooks.run('metricsUpdateCallback', this.metricsUpdateCallback, this.metrics.getMetrics());
          return completedResult;
        } catch (rawError) {
          const error = this.errorClassifier.classify(rawError, { provider: providerName });
          const durationMs = performance.now() - attemptStarted;
          providerError = error;
          lastError = error;
          attempts.push({ provider: providerName, attempt, success: false, durationMs, retryable: error.retryable, ambiguous: error.ambiguous, error: serializeError(error) });
          this.router.record(providerName, false, durationMs);
          if (error.retryable || error.ambiguous) this.circuitBreaker.failure(providerName, error);
          else this.circuitBreaker.neutral?.(providerName);
          await this.events.dispatch(PHONE_EVENTS.ATTEMPTED, { message, provider: providerName, attempt, error });

          if (error.ambiguous && this.profile.retryAmbiguous !== true) {
            this.metrics.recordFailure(performance.now() - started, providerName);
            const ambiguous = new AmbiguousDeliveryError(error.message, { provider: providerName, cause: error, details: { attempts } });
            await this.events.dispatch(PHONE_EVENTS.AMBIGUOUS, { message, error: ambiguous, attempts });
            await this.hooks.run('alertCallback', this.alertCallback, ambiguous);
            await this.hooks.run('metricsUpdateCallback', this.metricsUpdateCallback, this.metrics.getMetrics());
            throw ambiguous;
          }

          const elapsed = performance.now() - providerStarted;
          if (!this.retryPolicy.shouldRetry(error, attempt, elapsed)) break;
          this.logger?.warn?.('Phone provider attempt failed; retrying', { provider: providerName, attempt, code: error.code, retryable: error.retryable });
          previousDelay = await this.retryPolicy.wait(attempt, error, { signal: context.signal, previousDelay });
        }
      }

      if (providerError?.ambiguous && this.profile.fallbackAfterAmbiguous !== true) break;
      if (providerIndex < providerNames.length - 1) {
        const nextProvider = providerNames[providerIndex + 1];
        this.logger?.warn?.('Phone provider exhausted; using fallback', { provider: providerName, nextProvider, code: providerError?.code });
        this.metrics.increment('fallbacks_total', 1, { from: providerName, to: nextProvider });
        await this.events.dispatch(PHONE_EVENTS.FALLBACK, { message, provider: providerName, nextProvider, error: providerError });
      }
    }

    const failure = new AllProvidersFailedError(attempts, { cause: lastError });
    this.metrics.recordFailure(performance.now() - started, 'all');
    this.metrics.event('failed', { messageId: message.id, attempts: attempts.length });
    await this.events.dispatch(PHONE_EVENTS.FAILED, { message, error: failure, attempts });
    await this.hooks.run('alertCallback', this.alertCallback, failure);
    await this.hooks.run('metricsUpdateCallback', this.metricsUpdateCallback, this.metrics.getMetrics());
    throw failure;
  }
}

export default DeliveryPipeline;

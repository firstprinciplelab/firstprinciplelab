'use strict';

import { MessageResult } from '../message/MessageResult.mjs';
import { AllProvidersFailedError, AmbiguousDeliveryError, DeliveryTimeoutError } from '../errors/index.mjs';
import { DeliveryDeadline } from './DeliveryDeadline.mjs';

function attemptRecord(provider, error, classification, startedAt, retries = []) {
  return { provider, success: false, durationMs: Date.now() - startedAt, code: error?.code || null, message: error?.message || String(error), status: error?.status || null, retryable: classification.retryable, ambiguous: classification.ambiguous, retryAttempts: retries };
}

export class DeliveryPipeline {
  constructor(options = {}) {
    Object.assign(this, options);
  }

  async send(message, options = {}) {
    const startedAt = Date.now();
    const deadline = new DeliveryDeadline(options.deadlineMs || this.config.deliveryDeadlineMs, options.signal);
    const signal = deadline.signal;
    const attempts = [];
    try {
      await this.policies.evaluate(message, { signal, manager: this.manager });
      await this.rateLimiter.schedule({ signal, key: 'global', onWait: (result) => this.metrics.increment('rate_limit_waits_total', { scope: 'global' }) });
      if (message.tenantId && this.tenantRateLimiter) await this.tenantRateLimiter.schedule({ signal, key: `tenant:${message.tenantId}` });
      const route = await this.router.route(message, options);
      this.events.emit('phone:message:sending', { messageId: message.id, tenantId: message.tenantId, providers: route.providers });

      for (let index = 0; index < route.providers.length; index++) {
        const providerName = route.providers[index];
        const provider = this.providers.get(providerName);
        const circuit = this.circuits.get(providerName);
        const bulkhead = this.bulkheads.get(providerName);
        const retry = this.retryPolicies.get(providerName) || this.retryPolicy;
        const providerLimiter = this.providerRateLimiters.get(providerName);
        const providerStarted = Date.now();
        try {
          circuit?.canRequest(providerName);
          if (providerLimiter) await providerLimiter.schedule({ signal, key: `provider:${providerName}` });
          const execution = await bulkhead.run(() => retry.execute(
            ({ attempt }) => provider.send(message, { signal, attempt, trace: this.tracer.context(), idempotencyKey: message.idempotencyKey }),
            {
              signal,
              onRetry: ({ error, attempt, delayMs, classification }) => {
                this.metrics.increment('retries_total', { provider: providerName, kind: classification.kind });
                this.events.emit('phone:provider:retry', { messageId: message.id, provider: providerName, attempt, delayMs, code: error?.code || null });
                this.logger.warn('[phone] provider retry scheduled', { messageId: message.id, provider: providerName, attempt, delayMs, code: error?.code || null });
              },
            },
          ), { signal });
          const result = execution.value;
          circuit?.success();
          const durationMs = Date.now() - providerStarted;
          this.metrics.recordProvider(providerName, true, durationMs);
          this.metrics.increment('provider_attempts_total', { provider: providerName, outcome: 'success' });
          attempts.push({ provider: providerName, success: true, durationMs, retryAttempts: execution.attempts });
          await this.router.remember(route.stickyKey, providerName);
          const finalResult = new MessageResult({
            id: result.id || message.id,
            messageId: result.messageId,
            provider: providerName,
            status: result.status,
            accepted: result.accepted,
            queued: result.queued,
            to: result.to || message.to,
            from: result.from || message.from,
            segments: result.segments || message.segments,
            encoding: result.encoding || message.encoding,
            cost: result.cost,
            currency: result.currency,
            providerRequestId: result.providerRequestId,
            attempts,
            raw: result.raw,
            metadata: { ...result.metadata, tenantId: message.tenantId, clientReference: message.clientReference },
          });
          this.metrics.increment('messages_accepted_total', { provider: providerName });
          this.metrics.observe('delivery_duration_ms', Date.now() - startedAt, { provider: providerName });
          this.events.emit('phone:message:accepted', { message, result: finalResult });
          await this.audit.record('phone.message.accepted', { messageId: message.id, provider: providerName, tenantId: message.tenantId, to: message.to, segments: message.segments });
          await this.onAccepted?.(message, finalResult);
          return finalResult;
        } catch (error) {
          const classification = this.errorClassifier.classify(error);
          const durationMs = Date.now() - providerStarted;
          this.metrics.recordProvider(providerName, false, durationMs);
          this.metrics.increment('provider_attempts_total', { provider: providerName, outcome: classification.kind });
          circuit?.failure({ permanent: !classification.retryable });
          const record = attemptRecord(providerName, error, classification, providerStarted, error?.retryAttempts || []);
          attempts.push(record);

          if (classification.ambiguous) {
            const resolution = await this.ambiguousResolver.resolve(error, { provider, providerName, message, signal });
            if (resolution.action === 'accept') {
              return new MessageResult({ id: message.id, messageId: message.clientReference, provider: providerName, status: resolution.status || 'accepted', accepted: true, to: message.to, from: message.from, segments: message.segments, encoding: message.encoding, attempts, raw: null, metadata: { ambiguousResolved: true } });
            }
            if (resolution.action !== 'retry') {
              const ambiguous = new AmbiguousDeliveryError(undefined, { provider: providerName, cause: error, details: { attempts } });
              this.metrics.increment('ambiguous_deliveries_total', { provider: providerName });
              this.events.emit('phone:message:ambiguous', { message, error: ambiguous, attempts });
              throw ambiguous;
            }
          }

          const nextProvider = route.providers[index + 1];
          if (nextProvider) {
            this.metrics.increment('fallbacks_total', { from: providerName, to: nextProvider });
            this.events.emit('phone:provider:fallback', { messageId: message.id, from: providerName, to: nextProvider, error: record });
            this.logger.warn('[phone] provider failed; advancing fallback', { messageId: message.id, provider: providerName, nextProvider, code: error?.code || null });
          }
        }
      }

      const failure = new AllProvidersFailedError(attempts);
      this.metrics.increment('messages_failed_total');
      this.metrics.observe('delivery_duration_ms', Date.now() - startedAt, { provider: 'none' });
      this.events.emit('phone:message:failed', { message, error: failure, attempts });
      await this.audit.record('phone.message.failed', { messageId: message.id, tenantId: message.tenantId, to: message.to, attempts });
      await this.onFailed?.(message, failure);
      throw failure;
    } catch (error) {
      if (signal.aborted && !(error instanceof AllProvidersFailedError) && !(error instanceof AmbiguousDeliveryError)) {
        const timeout = new DeliveryTimeoutError(signal.reason?.message || 'Phone delivery deadline exceeded', { cause: error });
        this.metrics.increment('messages_failed_total', { reason: 'deadline' });
        throw timeout;
      }
      throw error;
    } finally { deadline.close(); }
  }
}

export default DeliveryPipeline;

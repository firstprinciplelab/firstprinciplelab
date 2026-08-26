"use strict";

const { MessageResult } = require('../message/MessageResult.cjs');
const {
  AllProvidersFailedError,
  PhoneValidationError,
  PhoneConfigurationError,
  AmbiguousDeliveryError,
} = require('../errors/index.cjs');
const { safeError, fingerprint } = require('../support/utilities.cjs');

/**
 * Coordinates admission, provider routing, retries, fallback, idempotency,
 * observability, and policy checks.
 *
 * Delivery-safety invariant:
 * once a provider call resolves successfully, no local hook, logger, metric,
 * event listener, or result-normalization failure is allowed to re-enter the
 * provider fallback loop. This prevents duplicate SMS/MMS delivery.
 */
class DeliveryPipeline {
  constructor(dependencies = {}) {
    Object.assign(this, dependencies);
    this.hooks ||= {};
  }

  async send(message) {
    const started = Date.now();
    this._safeMetric('recordSend', { messageId: message.id });
    await this._preflight(message);
    const key = message.idempotencyKey
      ? `${message.tenantId || 'global'}:${fingerprint(message.idempotencyKey, 32)}`
      : null;
    return this.idempotency.execute(key, () => this._deliver(message, started));
  }

  async _deliver(message, started) {
    await this.rateLimiter.schedule({
      scope: message.tenantId ? `tenant:${message.tenantId}` : 'global',
      signal: message.signal,
    });

    const candidates = this.router.route(message, this.providers);
    if (!candidates.length) {
      throw new PhoneConfigurationError('No configured phone provider is available for this message.');
    }

    const required = this.router.requiredCapabilities(message);
    const attempts = [];
    let previous = null;

    for (let index = 0; index < candidates.length; index++) {
      const name = candidates[index];
      const provider = this.providers.get(name);
      if (!provider) continue;

      const supports = this.router.supports(provider, required);
      if (!supports && this.profile.failOnUnsupportedCapability) {
        const error = new PhoneValidationError(
          `Provider ${name} does not support required capabilities: ${Array.from(required).join(', ')}`,
          {
            code: 'PHONE_PROVIDER_CAPABILITY_MISMATCH',
            details: { provider: name, required: Array.from(required) },
          },
        );
        attempts.push(attemptRecord(name, 0, error, {
          classification: 'permanent',
          retryable: false,
          ambiguous: false,
        }));
        if (message.provider && !(message.fallbackProviders?.length)) {
          return this._fail(message, attempts, started, error);
        }
        continue;
      }

      if (previous) {
        this._safeMetric('recordFallback', previous, name);
        this._emitIsolated('phone:provider:fallback', {
          message,
          from: previous,
          to: name,
          attempts: attempts.slice(),
        });
      }
      previous = name;

      const circuit = this.circuits.get(name);
      const bulkhead = this.bulkheads.get(name);
      const providerSupportsIdempotency = provider.supports?.('idempotency') === true;
      let execution;

      // Only the actual provider execution belongs inside this catch boundary.
      // Anything after it is post-accept work and must never trigger fallback.
      try {
        circuit?.beforeRequest?.();
        this._safeMetric('recordAttempt', name, { messageId: message.id });
        this._emitIsolated('phone:message:sending', { message, provider: name, attempt: 1 });

        execution = await bulkhead.run(
          () => this.retry.execute(
            ({ attempt, signal }) => provider.send(message, {
              attempt,
              signal,
              timeoutMs: message.timeoutMs,
              idempotencyKey: message.idempotencyKey,
            }),
            {
              provider: name,
              signal: message.signal,
              allowAmbiguousRetry: message.allowAmbiguousRetry,
              providerSupportsIdempotency,
            },
          ),
          { signal: message.signal },
        );
      } catch (error) {
        const classified = this.classifier.classify(error);
        this._safeCall(() => circuit?.failure?.(error, classified), 'circuit.failure');
        if (classified.ambiguous) this._safeMetric('recordAmbiguous', name);
        if (Array.isArray(error.attemptHistory)) {
          attempts.push(...error.attemptHistory.filter((item) => !attempts.includes(item)));
        } else {
          attempts.push(attemptRecord(name, 1, error, classified));
        }
        this._safeLog('error', `Provider "${name}" failed.`, {
          provider: name,
          code: error.code,
          retryable: classified.retryable,
          ambiguous: classified.ambiguous,
        });
        this._emitIsolated('phone:provider:failed', {
          message,
          provider: name,
          error: safeError(error),
          classified,
        });
        continue;
      }

      // Provider acceptance boundary. From here onward, never fall back.
      if (Array.isArray(execution?.history)) attempts.push(...execution.history);
      this._safeCall(() => circuit?.success?.(), 'circuit.success');

      let result;
      try {
        const base = execution.value instanceof MessageResult
          ? execution.value
          : new MessageResult({
            ...(execution.value || {}),
            raw: execution.value?.raw !== undefined ? execution.value.raw : execution.value,
          });
        result = new MessageResult({
          ...base,
          provider: name,
          messageId: message.id,
          to: message.to,
          durationMs: Date.now() - started,
          attempts,
          segments: message.encoding.segments,
          encoding: message.encoding.encoding,
          raw: base.raw,
        });
      } catch (normalizationError) {
        // The provider already returned success. Surface an ambiguous local
        // post-processing error rather than sending the message again.
        const error = new AmbiguousDeliveryError(
          'Provider accepted the message, but RawNode could not normalize the provider response.',
          {
            cause: normalizationError,
            provider: name,
            details: { attempts: attempts.slice(), messageId: message.id },
          },
        );
        this._safeMetric('recordAmbiguous', name);
        this._emitIsolated('phone:message:ambiguous', { message, error, provider: name, attempts });
        throw error;
      }

      await this._recordAccepted(message, result, name);
      return result;
    }

    return this._fail(message, attempts, started);
  }

  async _recordAccepted(message, result, provider) {
    this._safeMetric('recordSuccess', result.durationMs, {
      provider,
      messageId: message.id,
    });
    this._emitIsolated('phone:message:accepted', { message, result });

    // Post-accept hooks are deliberately isolated regardless of compatibility
    // profile. Throwing here could otherwise resend an already-accepted SMS.
    await this._runHookIsolated('onSuccess', this.hooks.onSuccess, result, message);
    await this._updateMetrics('success', result, { isolated: true });
  }

  async _fail(message, attempts, started, cause = null) {
    const error = new AllProvidersFailedError(attempts, { cause });
    this._safeMetric('recordFailure', Date.now() - started, {
      messageId: message.id,
      code: error.code,
    });
    this._emitIsolated('phone:message:failed', { message, error, attempts });

    // Alerting/telemetry must never replace the authoritative delivery error.
    await this._runHookIsolated('alertCallback', this.hooks.alertCallback, error, message);
    await this._runHookIsolated('onFailure', this.hooks.onFailure, error, message);
    await this._updateMetrics('failure', error, { isolated: true });
    throw error;
  }

  async _preflight(message) {
    if (message.expiresAt && message.expiresAt <= Date.now()) {
      throw new PhoneValidationError('Phone message has expired.', {
        code: 'PHONE_MESSAGE_EXPIRED',
      });
    }

    if (!message.bypassSuppression) {
      const suppressed = await this.suppression?.check?.(message.to, {
        tenantId: message.tenantId,
      });
      if (suppressed) {
        this._safeMetric('recordSuppressed', { messageId: message.id });
        throw new PhoneValidationError('Recipient is suppressed.', {
          code: 'PHONE_RECIPIENT_SUPPRESSED',
          details: { reason: suppressed.reason },
        });
      }
    }

    const quiet = this.quietHours?.evaluate?.(message);
    if (quiet && quiet.allowed === false) {
      throw new PhoneValidationError('Recipient is currently within configured quiet hours.', {
        code: 'PHONE_QUIET_HOURS',
        details: quiet,
      });
    }
  }

  async _updateMetrics(outcome, value, options = {}) {
    const args = [this.metrics?.getMetrics?.(), { outcome, value }];
    if (options.isolated !== false) {
      return this._runHookIsolated('metricsUpdateCallback', this.hooks.metricsUpdateCallback, ...args);
    }
    return this._runHook('metricsUpdateCallback', this.hooks.metricsUpdateCallback, ...args);
  }

  async _runHook(name, hook, ...args) {
    if (typeof hook !== 'function') return undefined;
    try {
      return await hook(...args);
    } catch (error) {
      this._recordHookFailure(name, error);
      if (this.profile.hookErrorPolicy === 'propagate') throw error;
      return undefined;
    }
  }

  async _runHookIsolated(name, hook, ...args) {
    if (typeof hook !== 'function') return undefined;
    try {
      return await hook(...args);
    } catch (error) {
      this._recordHookFailure(name, error);
      return undefined;
    }
  }

  _recordHookFailure(name, error) {
    this._safeMetric('recordHookFailure', name);
    this._safeLog('error', `Phone hook failed: ${name}`, {
      hook: name,
      error: safeError(error),
    });
    this._emitIsolated('phone:hook:failed', {
      hook: name,
      error: safeError(error),
    });
  }

  _safeMetric(method, ...args) {
    try {
      return this.metrics?.[method]?.(...args);
    } catch (error) {
      this._safeLog('error', `Phone metrics method failed: ${method}`, {
        method,
        error: safeError(error),
      });
      return undefined;
    }
  }

  _safeLog(level, message, context) {
    try {
      return this.logger?.[level]?.(message, context);
    } catch {
      return undefined;
    }
  }

  _safeCall(fn, name) {
    try {
      return fn();
    } catch (error) {
      this._safeLog('error', `Phone post-delivery operation failed: ${name}`, {
        operation: name,
        error: safeError(error),
      });
      return undefined;
    }
  }

  _emitIsolated(name, payload) {
    try {
      if (typeof this.events?.emitIsolated === 'function') {
        this.events.emitIsolated(name, payload);
      } else if (typeof this.events?.dispatch === 'function') {
        queueMicrotask(() => Promise.resolve(this.events.dispatch(name, payload)).catch((error) => {
          this._safeLog('error', `Phone event dispatch failed: ${name}`, {
            event: name,
            error: safeError(error),
          });
        }));
      }
    } catch (error) {
      this._safeLog('error', `Phone event dispatch failed: ${name}`, {
        event: name,
        error: safeError(error),
      });
    }
  }
}

function attemptRecord(provider, attempt, error, classified) {
  return {
    provider,
    attempt,
    ok: false,
    durationMs: 0,
    classification: classified.classification,
    retryable: classified.retryable,
    ambiguous: classified.ambiguous,
    error: safeError(error),
  };
}

module.exports = { DeliveryPipeline };

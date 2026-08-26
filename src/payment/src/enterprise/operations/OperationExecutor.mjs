'use strict';

import { PaymentResult } from '../domain/PaymentResult.mjs';
import {
  PaymentConfigurationError,
  PaymentPersistenceError,
  ProviderCapabilityError,
  normalizePaymentError,
} from '../errors/PaymentError.mjs';
import { canonicalPaymentOperation } from '../contracts/operations.mjs';
import { operationDescriptor } from './OperationCatalog.mjs';
import { createId, nowIso, sha256 } from '../support/stable.mjs';

/**
 * Canonical transaction pipeline shared by legacy methods, fluent builders,
 * queued jobs, service-provider calls, and application code.
 */
export class OperationExecutor {
  constructor(options = {}) {
    this.providers = options.providers || options.registry;
    this.configuration = options.configuration || null;
    this.contexts = options.contexts || options.contextManager || null;
    this.validator = options.validator || null;
    this.idempotency = options.idempotency || null;
    this.retry = options.retry;
    this.circuits = options.circuits;
    this.bulkhead = options.bulkhead;
    this.paymentStore = options.paymentStore || null;
    this.attemptStore = options.attemptStore || null;
    this.ledger = options.ledger || null;
    this.events = options.events || null;
    this.metrics = options.metrics || null;
    this.audit = options.audit || null;
    this.redactor = options.redactor || null;
    this.logger = options.logger || null;
    this.profile = options.profile || this.configuration?.profile || {};
    this.clock = options.clock || Date;
    this.idGenerator = options.idGenerator || { generate: (prefix = 'payop') => createId(prefix) };
  }

  async execute(input = {}) {
    const operation = canonicalPaymentOperation(input.operation);
    const descriptor = operationDescriptor(operation);
    if (!descriptor) {
      throw new PaymentConfigurationError(`Unknown payment operation [${input.operation}].`, {
        code: 'PAYMENT_OPERATION_UNKNOWN',
        details: { operation: input.operation },
      });
    }

    const providerName = String(input.provider || this.configuration?.get?.('default') || '').trim().toLowerCase();
    if (!providerName) throw new PaymentConfigurationError('A payment provider is required.');

    const parent = this.contexts?.current?.() || null;
    const contextValues = {
      ...(parent?.toJSON?.() || parent || {}),
      ...(input.context || {}),
      tenantId: input.tenantId ?? input.context?.tenantId ?? parent?.tenantId ?? null,
      actorId: input.actorId ?? input.context?.actorId ?? parent?.actorId ?? null,
      provider: providerName,
      operation,
      operationId: input.operationId || this.idGenerator.generate('payop'),
      metadata: {
        ...(parent?.metadata || {}),
        ...(input.context?.metadata || {}),
        ...(input.metadata || {}),
      },
    };
    const context = this.contexts?.create?.(contextValues) || contextValues;
    const payload = this.#normalize(operation, descriptor, input.data);
    const requireIdempotency = descriptor.write === true && (
      input.requireIdempotency === true
      || (input.requireIdempotency !== false && this.profile.requireWriteIdempotency === true)
    );

    const owned = () => this.#executeOwned({ operation, descriptor, providerName, context, payload, input });
    const run = () => this.idempotency
      ? this.idempotency.execute({
          scope: `${context.tenantId || '_'}:${providerName}:${operation}`,
          idempotencyKey: input.idempotencyKey,
          request: payload,
          required: requireIdempotency,
          ttlMs: input.idempotencyTtlMs,
          waitTimeoutMs: input.idempotencyWaitTimeoutMs,
          signal: input.signal,
          retainFailures: input.retainIdempotencyFailures,
        }, owned)
      : owned();

    return this.contexts?.run ? this.contexts.run(context, run) : run();
  }

  #normalize(operation, descriptor, data) {
    if (!this.validator || (!this.profile.validateWrites && descriptor.write)) return data;
    if (descriptor.validator == null && !descriptor.write) return data;
    const result = this.validator.validate(operation, data ?? {}, { profile: this.profile });
    return result.value;
  }

  async #executeOwned({ operation, descriptor, providerName, context, payload, input }) {
    const provider = this.providers.get(providerName, context);
    this.#assertCapability(providerName, provider, descriptor);

    const started = process.hrtime.bigint();
    const operationId = context.operationId;
    const labels = { provider: providerName, operation };
    this.metrics?.increment?.('operations_started', 1, labels);
    await this.#publish(`${descriptor.event}:attempting`, {
      provider: providerName,
      operation,
      operationId,
      tenantId: context.tenantId || null,
      traceId: context.traceId || null,
    }, context);

    try {
      const circuitKey = `${context.tenantId || '_'}:${context.providerAccount || '_'}:${providerName}:${operation}`;
      const circuit = this.circuits.get(circuitKey);
      const execution = await this.bulkhead.run(
        () => circuit.execute(
          () => this.retry.execute(
            ({ attempt }) => this.#invokeAttempt({
              provider,
              descriptor,
              operation,
              payload,
              providerName,
              context,
              input,
              operationId,
              attempt,
            }),
            {
              operation,
              provider: providerName,
              write: descriptor.write,
              idempotencyKey: input.idempotencyKey,
              idempotent: input.idempotent === true,
              signal: input.signal,
              maxAttempts: input.maxAttempts,
              allowAmbiguousRetry: input.allowAmbiguousRetry === true,
              onAttempt: async ({ attempt, error, retryable }) => {
                if (!retryable) return;
                this.metrics?.increment?.('retries', 1, { ...labels, code: error?.code || 'unknown' });
                await this.#publish(`${descriptor.event}:retrying`, {
                  provider: providerName,
                  operation,
                  operationId,
                  attempt,
                  code: error?.code || null,
                }, context);
              },
            },
          ),
          { key: circuitKey, provider: providerName, operation },
        ),
        { signal: input.signal, queueTimeoutMs: input.queueTimeoutMs },
      );

      const envelope = execution.value;
      const raw = envelope?.raw ?? envelope;
      const response = envelope?.response || null;
      const normalized = provider.normalize?.(raw, operation, response) || {};
      const status = normalizeStatus(normalized.status || raw?.status, raw, operation);
      const success = isSuccessful(status, raw);
      const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
      const amountMinor = normalized.amount?.amountMinor ?? normalized.amountMinor ?? raw?.amount ?? payload?.amount ?? null;
      const currency = normalized.amount?.currency ?? normalized.currency ?? raw?.currency ?? payload?.currency ?? null;
      const providerRequestId = normalized.providerRequestId
        || raw?.request_id
        || response?.providerRequestId
        || null;

      const record = {
        id: operationId,
        operationId,
        tenantId: context.tenantId || null,
        actorId: context.actorId || null,
        traceId: context.traceId || null,
        requestId: context.requestId || null,
        provider: providerName,
        providerAccount: context.providerAccount || null,
        providerId: normalized.id || raw?.id || null,
        providerRequestId,
        operation,
        status,
        success,
        amountMinor,
        amount: amountMinor,
        currency: currency ? String(currency).toUpperCase() : null,
        customerId: normalized.customerId || raw?.customer || null,
        idempotencyKeyHash: input.idempotencyKey ? sha256(input.idempotencyKey) : null,
        attempts: execution.attempts || 1,
        durationMs,
        metadata: input.metadata || payload?.metadata || null,
        createdAt: nowIso(this.clock),
      };

      let stored = null;
      try {
        stored = await persistRecord(this.paymentStore, record);
      } catch (error) {
        this.metrics?.increment?.('persistence_failures', 1, { ...labels, store: 'payment' });
        if (this.profile.failOnPersistenceError || this.profile.durableStoresRequired) {
          throw new PaymentPersistenceError('Provider operation completed but local payment state could not be persisted.', {
            cause: error,
            provider: providerName,
            operation,
            ambiguous: true,
            details: { operationId, providerId: record.providerId, providerRequestId },
          });
        }
        this.logger?.error?.('Payment persistence failed.', {
          operationId,
          error: error?.message || String(error),
        });
      }

      await this.#appendLedger({
        tenantId: context.tenantId || null,
        paymentId: stored?.id || operationId,
        operationId,
        provider: providerName,
        providerId: record.providerId,
        operation,
        type: success ? 'operation_succeeded' : 'operation_failed',
        status,
        amountMinor,
        currency,
        metadata: { attempts: record.attempts, providerRequestId },
      }, { providerName, operation, operationId });

      const result = new PaymentResult({
        success,
        provider: providerName,
        operation,
        id: normalized.id || raw?.id || stored?.id || operationId,
        status,
        amount: amountMinor,
        currency,
        customerId: normalized.customerId || raw?.customer || null,
        paymentMethodId: normalized.paymentMethodId || raw?.payment_method || null,
        providerRequestId,
        operationId,
        traceId: context.traceId || null,
        tenantId: context.tenantId || null,
        attempts: record.attempts,
        durationMs,
        raw,
        metadata: input.metadata || null,
        createdAt: record.createdAt,
      }, { freeze: this.profile.freezeResults === true });

      this.metrics?.increment?.('operations_completed', 1, {
        ...labels,
        outcome: success ? 'success' : 'failure',
        status,
      });
      this.metrics?.observe?.('operation_duration_seconds', durationMs / 1_000, {
        ...labels,
        outcome: success ? 'success' : 'failure',
      });
      await this.#publish(`${descriptor.event}:${success ? 'succeeded' : 'failed'}`, result.toJSON(), context);
      await this.#audit(`payment.${operation}`, {
        actorId: context.actorId,
        tenantId: context.tenantId,
        paymentId: result.id,
        provider: providerName,
        traceId: context.traceId,
        outcome: success ? 'success' : 'failure',
        metadata: { status, operationId },
      });
      return result;
    } catch (error) {
      const paymentError = normalizePaymentError(error, { provider: providerName, operation });
      const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
      this.metrics?.increment?.('operations_completed', 1, {
        ...labels,
        outcome: 'error',
        code: paymentError.code,
      });
      this.metrics?.observe?.('operation_duration_seconds', durationMs / 1_000, {
        ...labels,
        outcome: 'error',
      });

      const failureRecord = {
        id: operationId,
        operationId,
        tenantId: context.tenantId || null,
        actorId: context.actorId || null,
        traceId: context.traceId || null,
        requestId: context.requestId || null,
        provider: providerName,
        providerAccount: context.providerAccount || null,
        operation,
        status: 'failed',
        success: false,
        durationMs,
        error: paymentError.toJSON(),
        createdAt: nowIso(this.clock),
      };
      await persistRecord(this.paymentStore, failureRecord).catch(() => null);
      await this.#appendLedger({
        tenantId: context.tenantId || null,
        paymentId: operationId,
        operationId,
        provider: providerName,
        operation,
        type: 'operation_error',
        status: 'failed',
        metadata: { code: paymentError.code, ambiguous: paymentError.ambiguous },
      }, { providerName, operation, operationId, suppress: true });
      await this.#publish(`${descriptor.event}:failed`, {
        provider: providerName,
        operation,
        operationId,
        code: paymentError.code,
        message: paymentError.message,
        ambiguous: paymentError.ambiguous,
        tenantId: context.tenantId || null,
        traceId: context.traceId || null,
      }, context);
      await this.#audit(`payment.${operation}`, {
        actorId: context.actorId,
        tenantId: context.tenantId,
        paymentId: operationId,
        provider: providerName,
        traceId: context.traceId,
        outcome: 'error',
        metadata: { code: paymentError.code, ambiguous: paymentError.ambiguous },
      });
      throw paymentError;
    }
  }

  async #invokeAttempt({
    provider,
    descriptor,
    operation,
    payload,
    providerName,
    context,
    input,
    operationId,
    attempt,
  }) {
    const attemptId = `${operationId}:${attempt}`;
    const started = process.hrtime.bigint();
    const record = {
      id: attemptId,
      transactionId: operationId,
      operationId,
      attempt,
      tenantId: context.tenantId || null,
      actorId: context.actorId || null,
      traceId: context.traceId || null,
      requestId: context.requestId || null,
      provider: providerName,
      providerAccount: context.providerAccount || null,
      operation,
      status: 'started',
      requestHash: sha256(payload),
      idempotencyKeyHash: input.idempotencyKey ? sha256(input.idempotencyKey) : null,
      startedAt: nowIso(this.clock),
      createdAt: nowIso(this.clock),
    };

    try {
      await persistAttempt(this.attemptStore, record);
    } catch (error) {
      this.metrics?.increment?.('persistence_failures', 1, {
        provider: providerName,
        operation,
        store: 'attempts',
        phase: 'start',
      });
      if (this.profile.failOnPersistenceError || this.profile.durableStoresRequired) {
        throw new PaymentPersistenceError('The provider attempt could not be reserved before execution.', {
          cause: error,
          provider: providerName,
          operation,
          ambiguous: false,
          details: { operationId, attempt },
        });
      }
      this.logger?.error?.('Payment attempt reservation failed.', {
        operationId,
        attempt,
        error: error?.message || String(error),
      });
    }

    try {
      const envelope = await this.#invokeProvider(provider, descriptor, operation, payload, {
        idempotencyKey: input.idempotencyKey,
        context,
        signal: input.signal,
        timeoutMs: input.timeoutMs,
        operationId,
        attempt,
        allowHttpErrors: input.allowHttpErrors ?? this.profile.allowHttpErrorResults,
        headers: input.headers,
      });
      const raw = envelope?.raw ?? envelope;
      const response = envelope?.response || null;
      const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
      await updateAttempt(this.attemptStore, attemptId, {
        status: 'succeeded',
        providerId: raw?.id || null,
        providerRequestId: raw?.request_id || raw?.requestId || response?.providerRequestId || null,
        durationMs,
        completedAt: nowIso(this.clock),
      }).catch((error) => {
        this.metrics?.increment?.('persistence_failures', 1, {
          provider: providerName,
          operation,
          store: 'attempts',
          phase: 'success',
        });
        this.logger?.error?.('Payment attempt completion could not be persisted.', {
          operationId,
          attempt,
          error: error?.message || String(error),
        });
      });
      return envelope;
    } catch (error) {
      const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
      await updateAttempt(this.attemptStore, attemptId, {
        status: 'failed',
        durationMs,
        completedAt: nowIso(this.clock),
        errorCode: error?.code || null,
        errorMessage: this.redactor?.redact?.(error?.message || String(error)) || error?.message || String(error),
        retryable: error?.retryable === true,
        ambiguous: error?.ambiguous === true,
        providerStatus: error?.providerStatus ?? error?.statusCode ?? null,
      }).catch((persistenceError) => {
        this.metrics?.increment?.('persistence_failures', 1, {
          provider: providerName,
          operation,
          store: 'attempts',
          phase: 'failure',
        });
        this.logger?.error?.('Payment attempt failure could not be persisted.', {
          operationId,
          attempt,
          error: persistenceError?.message || String(persistenceError),
        });
      });
      throw error;
    }
  }

  #assertCapability(providerName, provider, descriptor) {
    if (this.profile.name === 'v1') return;
    if (typeof provider.supports === 'function') {
      if (!provider.supports(descriptor.capability)) throw new ProviderCapabilityError(providerName, descriptor.capability);
      return;
    }
    const capabilities = new Set(provider.capabilities || []);
    if (capabilities.size && !capabilities.has(descriptor.capability)) {
      throw new ProviderCapabilityError(providerName, descriptor.capability);
    }
  }

  async #invokeProvider(provider, descriptor, operation, payload, execution) {
    if (typeof provider.execute === 'function' && (typeof provider.supports === 'function' || provider.capabilities)) {
      return provider.execute(operation, payload, execution);
    }

    const method = descriptor.methods.find((candidate) => typeof provider[candidate] === 'function');
    if (!method) throw new ProviderCapabilityError(provider.name || execution.context?.provider || 'unknown', descriptor.capability);

    let args = [payload, execution];
    if (operation === 'subscriptions.cancel') args = [payload?.subscriptionId || payload?.id || payload, execution];
    else if (operation.endsWith('.retrieve')) args = [extractIdentifier(payload), execution];
    const raw = await provider[method](...args);
    return { raw, response: null };
  }

  async #appendLedger(entry, context = {}) {
    if (!this.ledger) return null;
    try { return await this.ledger.append(entry); }
    catch (error) {
      if (context.suppress !== true && (this.profile.failOnPersistenceError || this.profile.durableStoresRequired)) {
        throw new PaymentPersistenceError('Provider operation completed but the payment ledger could not be written.', {
          cause: error,
          ambiguous: true,
          provider: context.providerName,
          operation: context.operation,
          details: { operationId: context.operationId },
        });
      }
      this.logger?.error?.('Payment ledger append failed.', {
        operationId: context.operationId,
        error: error?.message || String(error),
      });
      return null;
    }
  }

  async #publish(name, payload, context) {
    if (this.profile.emitLifecycleEvents === false || !this.events) return null;
    try { return await this.events.publish(name, payload, context); }
    catch (error) {
      if (this.profile.isolateListenerErrors !== false) {
        this.logger?.error?.('Payment lifecycle event failed.', {
          event: name,
          error: error?.message || String(error),
        });
        return null;
      }
      throw error;
    }
  }

  async #audit(action, data) {
    try { return await this.audit?.record?.(action, data); }
    catch (error) {
      this.logger?.error?.('Payment audit record failed.', { action, error: error?.message || String(error) });
      return null;
    }
  }
}

async function persistAttempt(store, record) {
  if (!store) return null;
  if (typeof store.create === 'function') return store.create(record);
  if (typeof store.put === 'function') return store.put(record);
  throw new TypeError('Payment attempt store must expose create() or put().');
}

async function updateAttempt(store, id, changes) {
  if (!store) return null;
  if (typeof store.update === 'function') return store.update(id, changes);
  if (typeof store.put === 'function') return store.put({ id, ...changes });
  throw new TypeError('Payment attempt store must expose update() or put().');
}

async function persistRecord(store, record) {
  if (!store) return null;
  if (typeof store.create === 'function') return store.create(record);
  if (typeof store.put === 'function') return store.put(record);
  throw new TypeError('Payment store must expose create() or put().');
}

function extractIdentifier(value) {
  if (typeof value === 'string' || typeof value === 'number') return value;
  return value?.id || value?.paymentId || value?.customerId || value?.invoiceId
    || value?.subscriptionId || value?.refundId || value?.disputeId || value;
}

function normalizeStatus(value, raw, operation) {
  if (value) return String(value).toLowerCase();
  if (raw?.paid === true || raw?.captured === true) return 'succeeded';
  if (operation === 'payments.authorize') return 'authorized';
  if (operation === 'refunds.create') return 'refunded';
  return raw?.failure_code || raw?.error ? 'failed' : 'succeeded';
}

function isSuccessful(status, raw) {
  if (raw?.error || raw?.failure_code) return false;
  return !['failed', 'canceled', 'cancelled', 'declined', 'requires_payment_method'].includes(String(status).toLowerCase());
}

export default OperationExecutor;

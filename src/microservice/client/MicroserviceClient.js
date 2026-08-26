'use strict';

import { createServiceEnvelope } from '../envelope/ServiceEnvelope.js';
import { createServiceContext } from '../context/ServiceContext.js';
import { createTraceContext } from '../context/TraceContext.js';
import { Deadline } from '../resilience/Deadline.js';
import {
  ContractViolationError,
  DeliveryUncertainError,
  OperationNotFoundError,
  ServiceNotFoundError,
  SignatureVerificationError,
} from '../errors/MicroserviceError.js';
import { DeliveryState } from '../delivery/DeliveryState.js';
import { assertDeliveryAcknowledged } from '../delivery/DeliveryPolicy.js';
import { SemanticProfileEnforcer } from '../compatibility/SemanticProfileEnforcer.js';

export class MicroserviceClient {
  constructor(service, options = {}) {
    this.serviceName = String(service);
    this.contracts = options.contracts;
    this.discovery = options.discovery;
    this.transports = options.transports;
    this.selector = options.selector;
    this.resilience = options.resilience;
    this.signer = options.signer || null;
    this.metrics = options.metrics || null;
    this.recorder = options.recorder || null;
    this.defaults = options.defaults || {};
    this.profile = options.profile || {};
    this.enforcer = options.enforcer || new SemanticProfileEnforcer(
      this.profile,
      { versionPolicy: options.versionPolicy || 'major' },
    );
    this.sourceService = options.sourceService || null;
  }

  async call(operationName, payload = null, options = {}) {
    const service = this.contracts.service(this.serviceName);
    const operation = service.operation(operationName);
    if (!operation) throw new OperationNotFoundError(this.serviceName, operationName);

    if (
      (operation.idempotency.required || (
        operation.kind === 'command'
        && operation.delivery !== 'at-most-once'
        && this.profile.requireIdempotencyForCommands === true
      ))
      && !options.idempotencyKey
    ) {
      throw new ContractViolationError(
        `Operation '${service.name}.${operation.name}' requires an idempotency key.`,
        {
          code: 'MICROSERVICE_IDEMPOTENCY_REQUIRED',
          service: service.name,
          operation: operation.name,
        },
      );
    }

    const deadline = new Deadline({
      timeoutMs: options.timeoutMs || operation.timeoutMs || this.defaults.timeoutMs,
      deadlineAt: options.deadlineAt,
      signal: options.signal,
    });
    const logical = createServiceContext({
      messageId: options.messageId,
      requestId: options.requestId,
      correlationId: options.correlationId,
      causationId: options.causationId,
      tenantId: options.tenantId,
      principal: options.principal,
      sourceService: options.sourceService || this.sourceService,
      service: service.name,
      operation: operation.name,
      deadlineAt: deadline.deadlineAt,
      idempotencyKey: options.idempotencyKey,
      traceparent: options.traceparent,
      tracestate: options.tracestate,
      baggage: options.baggage,
      metadata: options.metadata,
    });

    const retryEnabled = options.retry !== false && operation.retry.enabled !== false;
    const configuredAttempts = Number(
      options.maxAttempts
      ?? operation.retry.maxAttempts
      ?? this.resilience.retry.maxAttempts,
    );
    const maxAttempts = retryEnabled
      ? Math.min(100, Math.max(1, Number.isFinite(configuredAttempts) ? Math.trunc(configuredAttempts) : 1))
      : 1;
    const declaredTransports = normalizeTransports(
      options.transport ? [options.transport] : options.transports || operation.transports,
    );
    const allowTransportFallback = this.enforcer.allowTransportFallback(options);
    const excluded = new Set();
    let pinnedTransport = options.transport ? String(options.transport) : null;
    let attempt = 0;
    let lastError = null;

    try {
      while (++attempt <= maxAttempts) {
        deadline.throwIfExpired();
        let instance = null;
        let adapter = null;
        let selection = null;
        let envelope = null;
        let instanceCount = 0;
        const started = performance.now();

        try {
          const discoveryTransports = pinnedTransport ? [pinnedTransport] : declaredTransports;
          let instances = await this.discovery.resolve(
            this.serviceName,
            this.enforcer.discoveryOptions({
              transports: discoveryTransports,
              required: true,
              includeDegraded: options.includeDegraded,
              expectedVersion: service.version,
              expectedContractHash: service.contractHash,
              versionPolicy: options.versionPolicy,
              refresh: options.refreshDiscovery === true,
            }),
          );

          if (!allowTransportFallback && !pinnedTransport) {
            pinnedTransport = chooseInitialTransport(this.transports, instances, declaredTransports);
            instances = instances.filter((entry) => entry.endpoint(pinnedTransport));
          }

          const allowedTransports = pinnedTransport ? [pinnedTransport] : declaredTransports;
          instanceCount = instances.length;
          instance = selectEndpoint(this.selector, instances, {
            service: this.serviceName,
            transports: allowedTransports,
            exclude: excluded,
            preferLocal: options.preferLocal ?? this.defaults.preferLocal,
            strategy: options.balancer,
            partitionKey: options.partitionKey ?? derivePartition(operation, payload),
            correlationId: logical.correlationId,
            allowEjectedFallback:
              options.allowEjectedFallback
              ?? this.defaults.allowEjectedFallback
              ?? false,
          });
          adapter = this.transports.select(instance, allowedTransports, { preferred: pinnedTransport });
          if (!allowTransportFallback) pinnedTransport ||= adapter.name;
          selection = this.selector.begin(instance);

          const attemptTrace = createTraceContext(logical.trace.traceparent, {
            tracestate: logical.trace.tracestate,
            baggage: logical.trace.baggage,
          });
          envelope = createServiceEnvelope({
            id: logical.messageId,
            messageId: logical.messageId,
            attemptId: `${logical.messageId}:${attempt}`,
            createdAt: logical.startedAt,
            service: service.name,
            serviceVersion: service.version,
            operation: operation.name,
            operationVersion: operation.version,
            kind: operation.kind,
            contractHash: service.contractHash,
            payload,
            sourceService: logical.sourceService,
            tenantId: logical.tenantId,
            principal: logical.principal,
            requestId: logical.requestId,
            correlationId: logical.correlationId,
            causationId: logical.causationId,
            idempotencyKey: logical.idempotencyKey,
            attempt,
            deadlineAt: deadline.deadlineAt,
            traceparent: attemptTrace.traceparent,
            tracestate: attemptTrace.tracestate,
            baggage: attemptTrace.baggage,
            metadata: logical.metadata,
          });

          const remote = adapter.name !== 'local';
          const signatureRequired = this.enforcer.requiresSignature({ remote });
          const shouldSign = this.enforcer.shouldSign({ remote, sign: options.sign });
          if (signatureRequired && !signerConfigured(this.signer)) {
            throw new SignatureVerificationError(
              'A configured signing capability is required for this microservice call.',
              {
                code: 'MICROSERVICE_SIGNING_KEY_MISSING',
                service: service.name,
                operation: operation.name,
                endpoint: instance.instanceId,
              },
            );
          }
          if (shouldSign) {
            if (!signerConfigured(this.signer)) {
              throw new SignatureVerificationError(
                'No microservice signing key is configured.',
                { code: 'MICROSERVICE_SIGNING_KEY_MISSING' },
              );
            }
            envelope = this.signer.sign(envelope);
          }

          const resilienceKey = this.resilience.key(
            service.name,
            operation.name,
            instance.instanceId,
          );
          let result = await this.resilience.execute(
            resilienceKey,
            () => adapter.call(instance, envelope, {
              ...options,
              signal: deadline.signal,
              deadlineAt: deadline.deadlineAt,
              operation,
            }),
            {
              signal: deadline.signal,
              circuit: operation.circuit,
              bulkhead: operation.bulkhead,
            },
          );
          result = assertDeliveryAcknowledged(operation.delivery, result, {
            service: service.name,
            operation: operation.name,
            endpoint: instance.instanceId,
            transport: adapter.name,
          });

          const durationMs = performance.now() - started;
          selection.finish({ ok: true, durationMs });
          this.metrics?.counter('client_calls_total', {
            service: service.name,
            operation: operation.name,
            transport: adapter.name,
            result: 'success',
          });
          this.metrics?.observe('client_duration_ms', {
            service: service.name,
            operation: operation.name,
            transport: adapter.name,
          }, durationMs);
          this.recorder?.record('client.completed', {
            service: service.name,
            operation: operation.name,
            instanceId: instance.instanceId,
            transport: adapter.name,
            durationMs,
            messageId: envelope.id,
            attemptId: envelope.attemptId,
            correlationId: envelope.correlationId,
            requestId: envelope.requestId,
            attempt,
            traceId: attemptTrace.traceId,
            spanId: attemptTrace.spanId,
            parentSpanId: attemptTrace.parentSpanId,
            ok: true,
          });
          return result.value;
        } catch (error) {
          const durationMs = performance.now() - started;
          selection?.finish({
            ok: false,
            durationMs,
            ejectionMs: shouldEject(error) ? undefined : 0,
          });
          if (instance) excluded.add(instance.instanceId);
          lastError = error;
          const transport = adapter?.name || pinnedTransport || 'discovery';
          this.metrics?.counter('client_calls_total', {
            service: service.name,
            operation: operation.name,
            transport,
            result: 'failure',
            code: error?.code || 'ERROR',
          });
          this.metrics?.observe('client_duration_ms', {
            service: service.name,
            operation: operation.name,
            transport,
          }, durationMs);
          this.recorder?.record('client.failed', {
            service: service.name,
            operation: operation.name,
            instanceId: instance?.instanceId || null,
            transport,
            durationMs,
            messageId: envelope?.id || logical.messageId,
            attemptId: envelope?.attemptId || `${logical.messageId}:${attempt}`,
            correlationId: envelope?.correlationId || logical.correlationId,
            requestId: envelope?.requestId || logical.requestId,
            attempt,
            traceId: envelope?.traceparent?.split?.('-')?.[1] || logical.trace.traceId,
            spanId: envelope?.traceparent?.split?.('-')?.[2] || null,
            ok: false,
            error,
          });

          const retry = this.resilience.retry.canRetry(
            error,
            this.enforcer.retryContext({
              attempt,
              maxAttempts,
              signal: deadline.signal,
              idempotent: operation.idempotent,
              idempotencyProtected: operation.idempotency.required === true,
              idempotencyKey: options.idempotencyKey,
              deliveryMode: operation.delivery,
            }),
          );
          if (!retry) {
            const protectedExecution = operation.idempotent
              || (operation.idempotency.required === true && Boolean(options.idempotencyKey));
            if (error?.delivery === DeliveryState.OUTCOME_UNKNOWN && !protectedExecution) {
              throw new DeliveryUncertainError(error.message, {
                cause: error,
                service: service.name,
                operation: operation.name,
                endpoint: instance?.instanceId || null,
              });
            }
            throw error;
          }

          // Once every currently visible instance has been attempted, allow the
          // selector to revisit an endpoint for safe idempotent retries.
          if (instanceCount > 0 && excluded.size >= instanceCount) excluded.clear();
          await this.resilience.retry.wait(attempt, {
            signal: deadline.signal,
            remainingMs: deadline.remainingMs(),
          });
        }
      }

      throw lastError || new ServiceNotFoundError(this.serviceName);
    } finally {
      deadline.close();
    }
  }

  query(name, payload, options = {}) { return this.call(name, payload, options); }
  command(name, payload, options = {}) { return this.call(name, payload, options); }
  emit(name, payload, options = {}) {
    return this.call(name, payload, {
      ...options,
      transports: options.transports || ['events'],
    });
  }

  proxy() {
    const client = this;
    return new Proxy(this, {
      get(target, property, receiver) {
        if (typeof property === 'symbol' || Reflect.has(target, property)) {
          const value = Reflect.get(target, property, receiver);
          return typeof value === 'function' ? value.bind(target) : value;
        }
        return (payload, options) => client.call(String(property), payload, options);
      },
    });
  }
}

function normalizeTransports(value) {
  const source = Array.isArray(value) ? value : [value];
  const output = [...new Set(source.map(String).map((entry) => entry.trim()).filter(Boolean))];
  if (!output.length) {
    throw new ContractViolationError('A microservice operation must declare at least one transport.', {
      code: 'MICROSERVICE_OPERATION_TRANSPORT_REQUIRED',
    });
  }
  return output;
}

function chooseInitialTransport(registry, instances, allowed) {
  for (const transport of allowed) {
    const adapter = registry.get(transport, { required: false });
    if (adapter && instances.some((instance) => adapter.supports(instance))) return transport;
  }
  throw Object.assign(new Error('No declared microservice transport is available.'), {
    code: 'MICROSERVICE_TRANSPORT_NOT_SELECTABLE',
    retryable: true,
    delivery: DeliveryState.NOT_ADMITTED,
  });
}

function selectEndpoint(selector, instances, options) {
  return selector.select(instances, options);
}

function derivePartition(operation, payload) {
  if (!operation.partitionKey) return null;
  if (typeof operation.partitionKey === 'function') return operation.partitionKey(payload);
  return String(operation.partitionKey)
    .split('.')
    .reduce((value, key) => value?.[key], payload);
}

function signerConfigured(signer) {
  if (!signer) return false;
  try {
    const snapshot = signer.snapshot?.();
    if (snapshot && 'configured' in snapshot) return snapshot.configured === true;
  } catch {}
  return Boolean(signer.key);
}

function shouldEject(error) {
  return error?.delivery === DeliveryState.NOT_ADMITTED
    || error?.delivery === DeliveryState.OUTCOME_UNKNOWN
    || /^MICROSERVICE_(?:HTTP|TCP|WS|UDP|UNIFIED|TRANSPORT|DISCOVERY)/.test(String(error?.code || ''))
    || ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EAI_AGAIN', 'EPIPE'].includes(error?.code);
}

export default MicroserviceClient;

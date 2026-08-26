'use strict';

import { createServiceEnvelope } from '../envelope/ServiceEnvelope.js';
import { createServiceContext } from '../context/ServiceContext.js';
import { Deadline } from '../resilience/Deadline.js';
import {
  ContractViolationError,
  DeliveryUncertainError,
  OperationNotFoundError,
  ServiceNotFoundError,
} from '../errors/MicroserviceError.js';
import { DeliveryState } from '../delivery/DeliveryState.js';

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
    this.sourceService = options.sourceService || null;
  }

  async call(operationName, payload = null, options = {}) {
    const service = this.contracts.service(this.serviceName);
    const operation = service.operation(operationName);
    if (!operation) throw new OperationNotFoundError(this.serviceName, operationName);
    if (operation.idempotency.required && !options.idempotencyKey) {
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
      options.maxAttempts ?? operation.retry.maxAttempts ?? this.resilience.retry.maxAttempts,
    );
    const maxAttempts = retryEnabled
      ? Math.min(100, Math.max(1, Number.isFinite(configuredAttempts) ? Math.trunc(configuredAttempts) : 1))
      : 1;
    const excluded = new Set();
    let attempt = 0;
    let lastError = null;

    try {
      while (++attempt <= maxAttempts) {
        deadline.throwIfExpired();
        let instance = null;
        let adapter = null;
        let selection = null;
        let envelope = null;
        const started = performance.now();

        try {
          const allowedTransports = options.transports || operation.transports;
          const instances = await this.discovery.resolve(this.serviceName, {
            transports: allowedTransports,
            required: true,
            includeDegraded: options.includeDegraded,
          });
          instance = selectEndpoint(this.selector, instances, {
            service: this.serviceName,
            transports: allowedTransports,
            exclude: excluded,
            preferLocal: options.preferLocal ?? this.defaults.preferLocal,
            strategy: options.balancer,
            partitionKey: options.partitionKey || derivePartition(operation, payload),
            correlationId: logical.correlationId,
          });
          adapter = this.transports.select(instance, allowedTransports);
          selection = this.selector.begin(instance);

          envelope = createServiceEnvelope({
            service: service.name,
            operation: operation.name,
            kind: operation.kind,
            version: operation.version,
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
            traceparent: logical.trace.traceparent,
            tracestate: logical.trace.tracestate,
            baggage: logical.trace.baggage,
            metadata: logical.metadata,
          });
          if (this.signer && options.sign !== false) envelope = this.signer.sign(envelope);

          const resilienceKey = this.resilience.key(
            service.name,
            operation.name,
            instance.instanceId,
          );
          const result = await this.resilience.execute(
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
            correlationId: envelope.correlationId,
            requestId: envelope.requestId,
            attempt,
            ok: true,
          });
          return result.value;
        } catch (error) {
          const durationMs = performance.now() - started;
          selection?.finish({ ok: false, durationMs });
          if (instance) excluded.add(instance.instanceId);
          lastError = error;
          const transport = adapter?.name || 'discovery';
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
            correlationId: envelope?.correlationId || logical.correlationId,
            requestId: envelope?.requestId || logical.requestId,
            attempt,
            ok: false,
            error,
          });

          const retry = this.resilience.retry.canRetry(error, {
            attempt,
            maxAttempts,
            idempotent: operation.idempotent,
            idempotencyKey: options.idempotencyKey,
          });
          if (!retry) {
            if (error?.delivery === DeliveryState.OUTCOME_UNKNOWN && !operation.idempotent) {
              throw new DeliveryUncertainError(error.message, {
                cause: error,
                service: service.name,
                operation: operation.name,
                endpoint: instance?.instanceId || null,
              });
            }
            throw error;
          }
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

function selectEndpoint(selector, instances, options) {
  try { return selector.select(instances, options); }
  catch (error) {
    if (error?.code !== 'MICROSERVICE_NO_SELECTABLE_ENDPOINTS' || !options.exclude?.size) throw error;
    options.exclude.clear();
    return selector.select(instances, options);
  }
}

function derivePartition(operation, payload) {
  if (!operation.partitionKey) return null;
  if (typeof operation.partitionKey === 'function') return operation.partitionKey(payload);
  return String(operation.partitionKey)
    .split('.')
    .reduce((value, key) => value?.[key], payload);
}

export default MicroserviceClient;

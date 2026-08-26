'use strict';

import { createServiceEnvelope, validateServiceEnvelope } from '../envelope/ServiceEnvelope.js';
import { runWithServiceContext } from '../context/ServiceContext.js';
import { Deadline } from '../resilience/Deadline.js';
import {
  AuthorizationError,
  ContractViolationError,
  DeliveryUncertainError,
  OperationNotFoundError,
  ServiceNotFoundError,
  SignatureVerificationError,
} from '../errors/MicroserviceError.js';
import { deliveryPolicy } from '../delivery/DeliveryPolicy.js';
import { SemanticProfileEnforcer } from '../compatibility/SemanticProfileEnforcer.js';
import { estimateBytes, errorRecord, sleep } from '../support/safe.js';
import MiddlewarePipeline from './MiddlewarePipeline.js';

export class ServiceDispatcher {
  constructor(options = {}) {
    this.contracts = options.contracts;
    this.validator = options.validator || null;
    this.gate = options.gate || null;
    this.security = options.security || null;
    this.signer = options.signer || null;
    this.profile = options.profile || {};
    this.enforcer = options.enforcer || new SemanticProfileEnforcer(
      this.profile,
      { versionPolicy: options.versionPolicy || 'major' },
    );
    this.idempotency = options.idempotency || null;
    this.inbox = options.inbox || null;
    this.metrics = options.metrics || null;
    this.recorder = options.recorder || null;
    this.events = options.events || null;
    this.container = options.container || null;
    this.options = options;
    this.handlers = new Map();
    this.globalMiddleware = [];
    this.serviceMiddleware = new Map();
    this.operationMiddleware = new Map();
    this.compiled = new Map();
    this.pipeline = new MiddlewarePipeline({
      container: this.container,
      maxDepth: options.maxMiddlewareDepth || 64,
    });
    this.accepting = true;
    this.active = 0;
    this.stats = {
      calls: 0,
      successes: 0,
      failures: 0,
      rejected: 0,
      duplicates: 0,
      duplicateWaits: 0,
      duplicateResults: 0,
      duplicateFailures: 0,
    };
  }

  register(service, handlers, options = {}) {
    const name = typeof service === 'string' ? service : service.name;
    if (!this.contracts.service(name, { required: false })) this.contracts.register(service);
    this.handlers.set(name, handlers || {});
    if (options.middleware) this.serviceMiddleware.set(name, options.middleware.flat());
    this.invalidateCompiled(name);
    return this;
  }

  unregister(service) {
    const name = String(service);
    this.handlers.delete(name);
    this.invalidateCompiled(name);
    return this;
  }

  use(...middleware) {
    this.globalMiddleware.push(...middleware.flat());
    this.compiled.clear();
    return this;
  }

  useService(service, ...middleware) {
    const name = String(service);
    this.serviceMiddleware.set(name, middleware.flat());
    this.invalidateCompiled(name);
    return this;
  }

  useOperation(service, operation, ...middleware) {
    const key = `${service}.${operation}`;
    this.operationMiddleware.set(key, middleware.flat());
    this.compiled.delete(key);
    return this;
  }

  async dispatch(input, options = {}) {
    if (!this.accepting && options.allowDuringDrain !== true) {
      this.stats.rejected++;
      throw Object.assign(new Error('Microservice host is draining.'), {
        code: 'MICROSERVICE_DRAINING',
        status: 503,
        retryable: true,
      });
    }

    const envelope = input?.schema ? input : createServiceEnvelope(input, this.options);
    const trustedLocal = options.transport === 'local' && options.trustedEnvelope === true;
    const remote = !trustedLocal;

    // Structural and byte-budget validation happens before contract lookup.
    // Profile-required wire metadata is mandatory at remote boundaries; trusted
    // in-process dispatch still verifies any metadata that is present.
    validateServiceEnvelope(envelope, {
      ...this.options,
      trustByteMetadata: trustedLocal,
      requireDeadline: remote && this.profile.requireDeadlines === true,
      requireServiceVersion: remote && this.profile.requireServiceVersion === true,
      requireOperationVersion:
        remote && (this.profile.requireOperationVersion === true || this.profile.strictContracts === true),
      requireAttemptIdentity: remote && this.profile.requireAttemptIdentity === true,
      requireContractHash: remote && this.profile.requireContractHash === true,
    });

    const service = this.contracts.service(envelope.service, { required: false });
    if (!service) throw new ServiceNotFoundError(envelope.service);
    const operation = service.operation(envelope.operation);
    if (!operation) throw new OperationNotFoundError(envelope.service, envelope.operation);
    const policy = deliveryPolicy(operation.delivery);

    this.enforcer.validateEnvelope(envelope, service, operation, {
      remote,
      transport: options.transport,
      enforceLocalContracts: options.enforceLocalContracts === true,
      versionPolicy: options.versionPolicy,
      operationVersionPolicy: options.operationVersionPolicy,
    });

    const signatureRequired = this.enforcer.requiresSignature({ remote });
    if ((signatureRequired || envelope.signature) && !this.signer) {
      throw new SignatureVerificationError(
        'No signature-verification capability is available.',
        { code: 'MICROSERVICE_SIGNATURE_CAPABILITY_MISSING' },
      );
    }
    if (this.signer) {
      this.signer.verify(envelope, {
        required: signatureRequired,
        // A valid duplicate must reach the durable inbox before suppression.
        allowReplay: policy.inbox,
      });
    }

    const handler = resolveHandler(this.handlers.get(service.name), operation.name);
    if (!handler) {
      throw new OperationNotFoundError(service.name, operation.name, {
        code: 'MICROSERVICE_HANDLER_MISSING',
      });
    }

    const deadline = new Deadline({
      deadlineAt: envelope.deadlineAt,
      timeoutMs: operation.timeoutMs || this.options.timeoutMs,
      signal: options.signal,
    });

    try {
      const baseContext = {
        envelope,
        service,
        operation,
        handler,
        transport: options.transport || null,
        instance: options.instance || null,
        signal: deadline.signal,
        deadlineAt: deadline.deadlineAt,
        container: this.container,
        app: options.app || null,
        startedAt: Date.now(),
        metadata: options.metadata || {},
        fencingToken: null,
      };
      const destination = this.compiledDestination(service.name, operation.name);
      const execute = async (lease = {}) => {
        const context = {
          ...baseContext,
          signal: lease.signal || baseContext.signal,
          fencingToken: lease.fencingToken ?? null,
          idempotencyOwner: lease.owner || null,
        };
        return await runWithServiceContext({
          ...envelope,
          messageId: envelope.id,
          service: service.name,
          operation: operation.name,
          deadlineAt: deadline.deadlineAt,
        }, () => destination(context));
      };

      const idempotencyKey = envelope.idempotencyKey;
      if (
        operation.kind === 'command'
        && operation.delivery !== 'at-most-once'
        && (this.options.requireIdempotencyForCommands || this.profile.requireIdempotencyForCommands)
        && !idempotencyKey
      ) {
        throw new ContractViolationError(
          `Command '${service.name}.${operation.name}' requires an idempotency key.`,
          {
            code: 'MICROSERVICE_IDEMPOTENCY_REQUIRED',
            service: service.name,
            operation: operation.name,
          },
        );
      }

      if ((operation.idempotent || operation.idempotency.required) && idempotencyKey) {
        if (!this.idempotency) {
          throw new ContractViolationError(
            'Idempotency storage is required but unavailable.',
            { code: 'MICROSERVICE_IDEMPOTENCY_STORE_REQUIRED' },
          );
        }
        return await this.idempotency.run(
          `${service.name}:${operation.name}:${idempotencyKey}`,
          envelope.payload,
          execute,
          {
            deadlineAt: deadline.deadlineAt,
            signal: deadline.signal,
            service: service.name,
            operation: operation.name,
          },
        );
      }

      return await execute();
    } finally {
      deadline.close();
    }
  }

  compiledDestination(service, operation) {
    const key = `${service}.${operation}`;
    let destination = this.compiled.get(key);
    if (destination) return destination;
    const middleware = [
      ...this.globalMiddleware,
      ...(this.serviceMiddleware.get(service) || []),
      ...(this.operationMiddleware.get(key) || []),
    ];
    destination = this.pipeline.compile(middleware, (context) => this.invoke(context));
    this.compiled.set(key, destination);
    return destination;
  }

  invalidateCompiled(service = null) {
    if (service == null) {
      this.compiled.clear();
      return;
    }
    const prefix = `${service}.`;
    for (const key of this.compiled.keys()) {
      if (key.startsWith(prefix)) this.compiled.delete(key);
    }
  }

  async invoke(context) {
    const { envelope, service, operation, handler } = context;
    const policy = deliveryPolicy(operation.delivery);
    const started = performance.now();
    this.active++;
    this.stats.calls++;
    this.metrics?.gauge(
      'active_operations',
      { service: service.name, operation: operation.name },
      this.active,
    );
    let inboxStarted = false;

    try {
      if (policy.inbox) {
        if (!this.inbox) {
          throw new ContractViolationError(
            `Delivery mode '${operation.delivery}' requires an inbox.`,
            { code: 'MICROSERVICE_INBOX_REQUIRED' },
          );
        }
        inboxStarted = await this.inbox.begin(envelope.id, {
          service: service.name,
          operation: operation.name,
          correlationId: envelope.correlationId,
          delivery: operation.delivery,
          attemptId: envelope.attemptId,
          deadlineAt: envelope.deadlineAt,
        });
        if (!inboxStarted) {
          return await this.resolveDuplicate(envelope, operation, policy, context);
        }
      }

      const payload = await validate(
        this.validator,
        envelope.payload,
        operation.input,
        context,
      );
      await authorize(this.gate, this.security, operation, context, this.options);
      const value = await handler(payload, context);

      const responseBytes = estimateBytes(value);
      if (responseBytes > Number(this.options.maxResponseBytes || 16 * 1024 * 1024)) {
        throw new ContractViolationError(
          'Microservice response exceeds configured limit.',
          {
            code: 'MICROSERVICE_RESPONSE_TOO_LARGE',
            status: 413,
            details: { responseBytes },
          },
        );
      }
      if (operation.output) {
        await validate(this.validator, value, operation.output, {
          ...context,
          phase: 'output',
        });
      }
      if (inboxStarted) await this.inbox.complete(envelope.id, value);

      const durationMs = performance.now() - started;
      this.stats.successes++;
      this.metrics?.counter('operations_total', {
        service: service.name,
        operation: operation.name,
        result: 'success',
      });
      this.metrics?.observe('operation_duration_ms', {
        service: service.name,
        operation: operation.name,
      }, durationMs);
      this.recorder?.record('operation.completed', {
        service: service.name,
        operation: operation.name,
        transport: context.transport,
        durationMs,
        messageId: envelope.id,
        attemptId: envelope.attemptId,
        correlationId: envelope.correlationId,
        requestId: envelope.requestId,
        ok: true,
      });
      emit(this.events, 'microservice:operation:completed', {
        service: service.name,
        operation: operation.name,
        durationMs,
        correlationId: envelope.correlationId,
      });
      return value;
    } catch (error) {
      if (inboxStarted) {
        await this.inbox.fail(envelope.id, error, {
          retain: policy.retainFailure,
        });
      }
      const durationMs = performance.now() - started;
      this.stats.failures++;
      this.metrics?.counter('operations_total', {
        service: service.name,
        operation: operation.name,
        result: 'failure',
        code: error?.code || 'ERROR',
      });
      this.metrics?.observe('operation_duration_ms', {
        service: service.name,
        operation: operation.name,
      }, durationMs);
      this.recorder?.record('operation.failed', {
        service: service.name,
        operation: operation.name,
        transport: context.transport,
        durationMs,
        messageId: envelope.id,
        attemptId: envelope.attemptId,
        correlationId: envelope.correlationId,
        requestId: envelope.requestId,
        ok: false,
        error,
      });
      emit(this.events, 'microservice:operation:failed', {
        service: service.name,
        operation: operation.name,
        durationMs,
        correlationId: envelope.correlationId,
        error: errorRecord(error),
      });
      throw error;
    } finally {
      this.active--;
      this.metrics?.gauge(
        'active_operations',
        { service: service.name, operation: operation.name },
        this.active,
      );
    }
  }

  async resolveDuplicate(envelope, operation, policy, context) {
    this.stats.duplicates++;
    let duplicate = await this.inbox.get?.(envelope.id);
    if (
      duplicate?.state === 'processing'
      && policy.awaitDuplicate
      && typeof this.inbox.wait === 'function'
    ) {
      this.stats.duplicateWaits++;
      duplicate = await this.inbox.wait(envelope.id, {
        deadlineAt: envelope.deadlineAt,
        signal: context.signal,
      });
    }

    if (!duplicate) {
      throw Object.assign(
        new Error('The duplicate inbox record disappeared before completion.'),
        { code: 'MICROSERVICE_INBOX_RECORD_LOST', retryable: true },
      );
    }

    if (duplicate.state === 'completed') {
      this.stats.duplicateResults++;
      if (policy.returnPreviousResult) return duplicate.result;
      return {
        duplicate: true,
        messageId: envelope.id,
        state: 'completed',
        result: duplicate.result,
      };
    }

    if (duplicate.state === 'failed') {
      this.stats.duplicateFailures++;
      throw new DeliveryUncertainError(
        duplicate.error?.message
        || 'A prior at-most-once delivery failed and cannot be re-executed.',
        {
          code: 'MICROSERVICE_DUPLICATE_PREVIOUSLY_FAILED',
          service: context.service.name,
          operation: operation.name,
          details: {
            previous: duplicate.error || null,
            messageId: envelope.id,
          },
        },
      );
    }

    throw Object.assign(
      new Error('A duplicate microservice message is still being processed.'),
      {
        code: 'MICROSERVICE_DUPLICATE_IN_PROGRESS',
        status: 409,
        retryable: true,
        details: { messageId: envelope.id, state: duplicate.state || null },
      },
    );
  }

  beginDrain() { this.accepting = false; }
  resume() { this.accepting = true; }

  async waitForIdle(timeoutMs = 15_000, options = {}) {
    const deadline = Date.now() + timeoutMs;
    while (this.active > 0 && Date.now() < deadline) {
      await sleep(10, { signal: options.signal, ref: options.ref !== false });
    }
    return this.active === 0;
  }

  health() {
    return {
      ok: true,
      ready: this.accepting,
      accepting: this.accepting,
      active: this.active,
      services: this.handlers.size,
      stats: { ...this.stats },
    };
  }

  snapshot() {
    return {
      ...this.health(),
      handlers: [...this.handlers.keys()],
      compiledPipelines: this.compiled.size,
      profile: this.enforcer.snapshot(),
    };
  }
}

async function validate(validator, payload, schema, context) {
  if (!schema) return payload;
  if (typeof schema === 'function') {
    const result = await schema(payload, context);
    if (result === false || result?.ok === false) {
      throw new ContractViolationError(
        result?.message || 'Microservice validation failed.',
        {
          code: 'MICROSERVICE_VALIDATION_FAILED',
          details: result?.errors,
        },
      );
    }
    return result?.value ?? payload;
  }
  if (!validator) {
    throw new ContractViolationError(
      'The operation declares a schema but no validator capability is available.',
      { code: 'MICROSERVICE_VALIDATOR_REQUIRED' },
    );
  }
  if (typeof validator.validate === 'function') {
    const result = await validator.validate(payload, schema, {
      signal: context.signal,
    });
    return result?.value ?? result?.data ?? payload;
  }
  if (typeof validator.make === 'function') {
    const result = await validator.make(payload, schema).validate({
      signal: context.signal,
    });
    if (result?.fails?.()) {
      throw new ContractViolationError(
        'Microservice validation failed.',
        {
          code: 'MICROSERVICE_VALIDATION_FAILED',
          details: result.errors?.all?.(),
        },
      );
    }
    return result?.value ?? result?.data ?? payload;
  }
  throw new ContractViolationError(
    'The configured validator does not expose validate() or make().',
    { code: 'MICROSERVICE_VALIDATOR_CONTRACT_INVALID' },
  );
}

async function authorize(gate, security, operation, context, options = {}) {
  const auth = operation.authorization || {};
  if (auth.tenantRequired && !context.envelope.tenantId) {
    throw new AuthorizationError(
      'A tenant is required for this microservice operation.',
      { code: 'MICROSERVICE_TENANT_REQUIRED' },
    );
  }
  if (auth.permission) {
    let checked = false;
    if (gate?.authorize) {
      checked = true;
      const result = await gate.authorize(
        auth.permission,
        context.envelope.principal,
        context,
      );
      if (result === false || result?.allowed === false) throw new AuthorizationError();
    } else if (gate?.allows) {
      checked = true;
      if (!(await gate.allows(
        auth.permission,
        context.envelope.principal,
        context,
      ))) throw new AuthorizationError();
    } else if (security?.authorize) {
      checked = true;
      const result = await security.authorize(auth.permission, context);
      if (result === false || result?.allowed === false) throw new AuthorizationError();
    }
    if (!checked && options.failClosedAuthorization === true) {
      throw new AuthorizationError(
        'No authorization capability is available for a protected microservice operation.',
        { code: 'MICROSERVICE_AUTHORIZATION_CAPABILITY_MISSING' },
      );
    }
  }
  if (auth.policy) {
    if (security?.evaluate) {
      const result = await security.evaluate(auth.policy, context);
      if (result === false || result?.allowed === false) throw new AuthorizationError();
    } else if (options.failClosedAuthorization === true) {
      throw new AuthorizationError(
        'No policy engine is available for a protected microservice operation.',
        { code: 'MICROSERVICE_POLICY_CAPABILITY_MISSING' },
      );
    }
  }
}

function resolveHandler(handlers, operation) {
  if (!handlers) return null;
  if (typeof handlers === 'function') return handlers;
  const value = handlers[operation];
  if (typeof value === 'function') return value.bind(handlers);
  if (handlers.handle && typeof handlers.handle === 'function') {
    return (payload, context) => handlers.handle(operation, payload, context);
  }
  return null;
}

function emit(events, name, payload) {
  try {
    if (typeof events?.dispatch === 'function') events.dispatch(name, payload);
    else events?.emit?.(name, payload);
  } catch {}
}

export default ServiceDispatcher;

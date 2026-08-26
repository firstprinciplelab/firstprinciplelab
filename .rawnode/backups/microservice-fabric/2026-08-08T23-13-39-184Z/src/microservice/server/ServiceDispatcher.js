'use strict';

import { createServiceEnvelope, validateServiceEnvelope } from '../envelope/ServiceEnvelope.js';
import { runWithServiceContext } from '../context/ServiceContext.js';
import { AuthorizationError, ContractViolationError, OperationNotFoundError, ServiceNotFoundError } from '../errors/MicroserviceError.js';
import { estimateBytes, errorRecord } from '../support/safe.js';
import MiddlewarePipeline from './MiddlewarePipeline.js';

export class ServiceDispatcher {
  constructor(options = {}) {
    this.contracts = options.contracts; this.validator = options.validator || null; this.gate = options.gate || null; this.security = options.security || null; this.signer = options.signer || null; this.idempotency = options.idempotency || null; this.inbox = options.inbox || null; this.metrics = options.metrics || null; this.recorder = options.recorder || null; this.events = options.events || null; this.container = options.container || null; this.options = options;
    this.handlers = new Map(); this.globalMiddleware = []; this.serviceMiddleware = new Map(); this.operationMiddleware = new Map(); this.compiled = new Map(); this.pipeline = new MiddlewarePipeline({ container: this.container, maxDepth: options.maxMiddlewareDepth || 64 }); this.accepting = true; this.active = 0; this.stats = { calls: 0, successes: 0, failures: 0, rejected: 0, duplicates: 0 };
  }
  register(service, handlers, options = {}) { const name = typeof service === 'string' ? service : service.name; if (!this.contracts.service(name, { required: false })) this.contracts.register(service); this.handlers.set(name, handlers || {}); if (options.middleware) this.serviceMiddleware.set(name, options.middleware.flat()); this.invalidateCompiled(name); return this; }
  unregister(service) { const name = String(service); this.handlers.delete(name); this.invalidateCompiled(name); return this; }
  use(...middleware) { this.globalMiddleware.push(...middleware.flat()); this.compiled.clear(); return this; }
  useService(service, ...middleware) { const name = String(service); this.serviceMiddleware.set(name, middleware.flat()); this.invalidateCompiled(name); return this; }
  useOperation(service, operation, ...middleware) { const key = `${service}.${operation}`; this.operationMiddleware.set(key, middleware.flat()); this.compiled.delete(key); return this; }
  async dispatch(input, options = {}) {
    if (!this.accepting && options.allowDuringDrain !== true) { this.stats.rejected++; throw Object.assign(new Error('Microservice host is draining.'), { code: 'MICROSERVICE_DRAINING', status: 503, retryable: true }); }
    const envelope = input?.schema ? input : createServiceEnvelope(input, this.options); validateServiceEnvelope(envelope, {
      ...this.options,
      trustByteMetadata: options.transport === 'local' && options.trustedEnvelope === true,
    });
    const service = this.contracts.service(envelope.service, { required: false }); if (!service) throw new ServiceNotFoundError(envelope.service);
    const operation = service.operation(envelope.operation); if (!operation) throw new OperationNotFoundError(envelope.service, envelope.operation);
    if (envelope.contractHash && envelope.contractHash !== service.contractHash) throw new ContractViolationError('Microservice contract hash mismatch.', { code: 'MICROSERVICE_CONTRACT_HASH_MISMATCH', service: service.name, operation: operation.name, details: { expected: service.contractHash, actual: envelope.contractHash } });
    this.signer?.verify?.(envelope, {
      required: this.options.requireSignatures === true,
      allowReplay: !!this.inbox && operation.delivery !== 'best-effort',
    });
    const handler = resolveHandler(this.handlers.get(service.name), operation.name); if (!handler) throw new OperationNotFoundError(service.name, operation.name, { code: 'MICROSERVICE_HANDLER_MISSING' });
    const context = { envelope, service, operation, handler, transport: options.transport || null, instance: options.instance || null, signal: options.signal || null, container: this.container, app: options.app || null, startedAt: Date.now(), metadata: options.metadata || {} };
    const destination = this.compiledDestination(service.name, operation.name);
    const execute = () => runWithServiceContext({ ...envelope, service: service.name, operation: operation.name }, () => destination(context));
    const idempotencyKey = envelope.idempotencyKey;
    if (operation.kind === 'command' && this.options.requireIdempotencyForCommands && !idempotencyKey) throw new ContractViolationError(`Command '${service.name}.${operation.name}' requires an idempotency key.`, { code: 'MICROSERVICE_IDEMPOTENCY_REQUIRED' });
    if ((operation.idempotent || operation.idempotency.required) && idempotencyKey && this.idempotency) return await this.idempotency.run(`${service.name}:${operation.name}:${idempotencyKey}`, envelope.payload, execute, { deadlineAt: envelope.deadlineAt });
    return await execute();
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
    if (service == null) { this.compiled.clear(); return; }
    const prefix = `${service}.`;
    for (const key of this.compiled.keys()) if (key.startsWith(prefix)) this.compiled.delete(key);
  }

  async invoke(context) {
    const { envelope, service, operation, handler } = context; const started = performance.now(); this.active++; this.stats.calls++;
    this.metrics?.gauge('active_operations', { service: service.name, operation: operation.name }, this.active);
    let inboxStarted = false;
    try {
      if (this.inbox && operation.delivery !== 'best-effort') {
        inboxStarted = await this.inbox.begin(envelope.id, {
          service: service.name,
          operation: operation.name,
          correlationId: envelope.correlationId,
        });
        if (!inboxStarted) {
          this.stats.duplicates++;
          const duplicate = await this.inbox.get?.(envelope.id);
          return duplicate?.result ?? { duplicate: true, messageId: envelope.id, state: duplicate?.state || null };
        }
      }
      const payload = await validate(this.validator, envelope.payload, operation.input, context);
      await authorize(this.gate, this.security, operation, context, this.options);
      const value = await handler(payload, context);
      const responseBytes = estimateBytes(value); if (responseBytes > Number(this.options.maxResponseBytes || 16 * 1024 * 1024)) throw new ContractViolationError('Microservice response exceeds configured limit.', { code: 'MICROSERVICE_RESPONSE_TOO_LARGE', status: 413, details: { responseBytes } });
      if (operation.output) await validate(this.validator, value, operation.output, { ...context, phase: 'output' });
      if (inboxStarted) await this.inbox.complete(envelope.id, value);
      const durationMs = performance.now() - started; this.stats.successes++; this.metrics?.counter('operations_total', { service: service.name, operation: operation.name, result: 'success' }); this.metrics?.observe('operation_duration_ms', { service: service.name, operation: operation.name }, durationMs); this.recorder?.record('operation.completed', { service: service.name, operation: operation.name, transport: context.transport, durationMs, correlationId: envelope.correlationId, requestId: envelope.requestId, ok: true }); emit(this.events, 'microservice:operation:completed', { service: service.name, operation: operation.name, durationMs, correlationId: envelope.correlationId }); return value;
    } catch (error) {
      if (inboxStarted) await this.inbox.fail(envelope.id, error); const durationMs = performance.now() - started; this.stats.failures++; this.metrics?.counter('operations_total', { service: service.name, operation: operation.name, result: 'failure', code: error?.code || 'ERROR' }); this.metrics?.observe('operation_duration_ms', { service: service.name, operation: operation.name }, durationMs); this.recorder?.record('operation.failed', { service: service.name, operation: operation.name, transport: context.transport, durationMs, correlationId: envelope.correlationId, requestId: envelope.requestId, ok: false, error }); emit(this.events, 'microservice:operation:failed', { service: service.name, operation: operation.name, durationMs, correlationId: envelope.correlationId, error: errorRecord(error) }); throw error;
    } finally { this.active--; this.metrics?.gauge('active_operations', { service: service.name, operation: operation.name }, this.active); }
  }
  beginDrain() { this.accepting = false; }
  resume() { this.accepting = true; }
  async waitForIdle(timeoutMs = 15_000) { const deadline = Date.now() + timeoutMs; while (this.active > 0 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 10)); return this.active === 0; }
  health() { return { ok: true, ready: this.accepting, accepting: this.accepting, active: this.active, services: this.handlers.size, stats: { ...this.stats } }; }
  snapshot() { return { ...this.health(), handlers: [...this.handlers.keys()], compiledPipelines: this.compiled.size }; }
}
async function validate(validator, payload, schema, context) { if (!schema || !validator) return payload; if (typeof schema === 'function') { const result = await schema(payload, context); if (result === false || result?.ok === false) throw new ContractViolationError(result?.message || 'Microservice validation failed.', { code: 'MICROSERVICE_VALIDATION_FAILED', details: result?.errors }); return result?.value ?? payload; } if (typeof validator.validate === 'function') { const result = await validator.validate(payload, schema, { signal: context.signal }); return result?.value ?? result?.data ?? payload; } if (typeof validator.make === 'function') { const result = await validator.make(payload, schema).validate(); if (result?.fails?.()) throw new ContractViolationError('Microservice validation failed.', { code: 'MICROSERVICE_VALIDATION_FAILED', details: result.errors?.all?.() }); return payload; } return payload; }
async function authorize(gate, security, operation, context, options = {}) {
  const auth = operation.authorization || {};
  if (auth.tenantRequired && !context.envelope.tenantId) throw new AuthorizationError('A tenant is required for this microservice operation.', { code: 'MICROSERVICE_TENANT_REQUIRED' });
  if (auth.permission) {
    let checked = false;
    if (gate?.authorize) { checked = true; const result = await gate.authorize(auth.permission, context.envelope.principal, context); if (result === false || result?.allowed === false) throw new AuthorizationError(); }
    else if (gate?.allows) { checked = true; if (!(await gate.allows(auth.permission, context.envelope.principal, context))) throw new AuthorizationError(); }
    else if (security?.authorize) { checked = true; const result = await security.authorize(auth.permission, context); if (result === false || result?.allowed === false) throw new AuthorizationError(); }
    if (!checked && options.failClosedAuthorization === true) throw new AuthorizationError('No authorization capability is available for a protected microservice operation.', { code: 'MICROSERVICE_AUTHORIZATION_CAPABILITY_MISSING' });
  }
  if (auth.policy) {
    if (security?.evaluate) { const result = await security.evaluate(auth.policy, context); if (result === false || result?.allowed === false) throw new AuthorizationError(); }
    else if (options.failClosedAuthorization === true) throw new AuthorizationError('No policy engine is available for a protected microservice operation.', { code: 'MICROSERVICE_POLICY_CAPABILITY_MISSING' });
  }
}
function resolveHandler(handlers, operation) { if (!handlers) return null; if (typeof handlers === 'function') return handlers; const value = handlers[operation]; if (typeof value === 'function') return value.bind(handlers); if (handlers.handle && typeof handlers.handle === 'function') return (payload, context) => handlers.handle(operation, payload, context); return null; }
function emit(events, name, payload) { try { if (typeof events?.dispatch === 'function') events.dispatch(name, payload); else events?.emit?.(name, payload); } catch {} }
export default ServiceDispatcher;

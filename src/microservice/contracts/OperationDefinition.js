'use strict';

import { deepFreeze, deepMerge, normalizeIdentifier, parseDurationMs } from '../support/safe.js';
import { ContractViolationError } from '../errors/MicroserviceError.js';

export const OPERATION_KINDS = Object.freeze(['command', 'query', 'event', 'stream']);
export const DELIVERY_MODES = Object.freeze(['best-effort', 'at-most-once', 'at-least-once', 'request-ack']);

export class OperationDefinition {
  constructor(name, input = {}, service = null) {
    this.name = normalizeIdentifier(name, 'Operation name');
    this.service = service ? normalizeIdentifier(service, 'Service name') : null;
    this.kind = String(input.kind || 'command').toLowerCase();
    if (!OPERATION_KINDS.includes(this.kind)) throw new ContractViolationError(`Unsupported operation kind '${this.kind}'.`, { code: 'MICROSERVICE_OPERATION_KIND_INVALID' });
    this.version = String(input.version || '1.0.0');
    this.description = input.description ? String(input.description) : null;
    this.idempotent = input.idempotent === true || this.kind === 'query';
    this.readOnly = input.readOnly === true || this.kind === 'query';
    this.delivery = String(input.delivery || (this.kind === 'event' ? 'at-least-once' : 'request-ack'));
    if (!DELIVERY_MODES.includes(this.delivery)) throw new ContractViolationError(`Unsupported delivery mode '${this.delivery}'.`, { code: 'MICROSERVICE_DELIVERY_MODE_INVALID' });
    this.timeoutMs = parseDurationMs(input.timeoutMs, 15_000, { min: 1 });
    this.transports = Object.freeze([...new Set((input.transports || defaultTransports(this.kind)).map(String))]);
    this.input = deepFreeze(input.input || input.schema || null);
    this.output = deepFreeze(input.output || null);
    this.errors = deepFreeze(Array.isArray(input.errors) ? input.errors.map((entry) => ({ ...entry })) : []);
    this.authorization = deepFreeze(deepMerge({ permission: null, policy: null, tenantRequired: false }, input.authorization || {}));
    this.retry = deepFreeze(deepMerge({ enabled: this.idempotent, maxAttempts: null }, input.retry || {}));
    this.circuit = deepFreeze(deepMerge({}, input.circuit || {}));
    this.bulkhead = deepFreeze(deepMerge({}, input.bulkhead || {}));
    this.idempotency = deepFreeze(deepMerge({ required: this.kind === 'command' && this.idempotent, key: null }, input.idempotency || {}));
    this.partitionKey = input.partitionKey || null;
    this.tags = Object.freeze([...new Set((input.tags || []).map(String))]);
    this.metadata = deepFreeze(deepMerge({}, input.metadata || {}));
    Object.freeze(this);
  }

  toJSON() {
    return {
      name: this.name, service: this.service, kind: this.kind, version: this.version,
      description: this.description, idempotent: this.idempotent, readOnly: this.readOnly,
      delivery: this.delivery, timeoutMs: this.timeoutMs, transports: [...this.transports],
      input: this.input, output: this.output, errors: this.errors, authorization: this.authorization,
      retry: this.retry, circuit: this.circuit, bulkhead: this.bulkhead,
      idempotency: this.idempotency, partitionKey: this.partitionKey, tags: [...this.tags], metadata: this.metadata,
    };
  }
}

function defaultTransports(kind) {
  if (kind === 'event') return ['events', 'tcp', 'http'];
  if (kind === 'stream') return ['ws', 'tcp'];
  return ['local', 'tcp', 'http'];
}

export function defineOperation(name, input = {}) { return new OperationDefinition(name, input); }
export default OperationDefinition;

'use strict';

import { deepFreeze, deepMerge, normalizeIdentifier, sha256, stableStringify } from '../support/safe.js';
import { ContractViolationError } from '../errors/MicroserviceError.js';
import { OperationDefinition } from './OperationDefinition.js';

export class ServiceDefinition {
  constructor(name, input = {}) {
    this.name = normalizeIdentifier(name, 'Service name');
    this.version = String(input.version || '1.0.0');
    this.description = input.description ? String(input.description) : null;
    this.namespace = String(input.namespace || 'default');
    this.owner = input.owner ? String(input.owner) : null;
    this.buildId = input.buildId ? String(input.buildId) : null;
    this.capabilities = Object.freeze([...new Set((input.capabilities || []).map(String))]);
    this.tags = Object.freeze([...new Set((input.tags || []).map(String))]);
    this.dependencies = deepFreeze((input.dependencies || []).map((entry) => normalizeDependency(entry)));
    this.endpoints = deepFreeze(deepMerge({}, input.endpoints || {}));
    this.metadata = deepFreeze(deepMerge({}, input.metadata || {}));
    const source = input.operations || {};
    const operations = new Map();
    for (const [operationName, definition] of Object.entries(source)) {
      const operation = definition instanceof OperationDefinition
        ? new OperationDefinition(operationName, definition.toJSON(), this.name)
        : new OperationDefinition(operationName, definition, this.name);
      if (operations.has(operation.name)) throw new ContractViolationError(`Duplicate operation '${this.name}.${operation.name}'.`, { code: 'MICROSERVICE_OPERATION_DUPLICATE' });
      operations.set(operation.name, operation);
    }
    if (!operations.size && input.abstract !== true) throw new ContractViolationError(`Service '${this.name}' must define at least one operation.`, { code: 'MICROSERVICE_SERVICE_EMPTY' });
    this.operations = operations;
    this.contractHash = sha256(stableStringify(this.toJSON({ includeHash: false })));
    Object.freeze(this);
  }

  operation(name) { return this.operations.get(String(name)) || null; }
  hasOperation(name) { return this.operations.has(String(name)); }
  toJSON(options = {}) {
    const value = {
      schema: 'rawnode.microservice.service/v1',
      name: this.name, version: this.version, description: this.description,
      namespace: this.namespace, owner: this.owner, buildId: this.buildId,
      capabilities: [...this.capabilities], tags: [...this.tags], dependencies: this.dependencies,
      endpoints: this.endpoints, metadata: this.metadata,
      operations: Object.fromEntries([...this.operations].map(([name, operation]) => [name, operation.toJSON()])),
    };
    if (options.includeHash !== false) value.contractHash = this.contractHash;
    return value;
  }
}

function normalizeDependency(input) {
  if (typeof input === 'string') return { service: normalizeIdentifier(input, 'Service dependency'), version: null, optional: false };
  return deepFreeze({ service: normalizeIdentifier(input.service || input.name, 'Service dependency'), version: input.version ? String(input.version) : null, optional: input.optional === true });
}

export function defineService(name, input = {}) { return new ServiceDefinition(name, input); }
export default ServiceDefinition;

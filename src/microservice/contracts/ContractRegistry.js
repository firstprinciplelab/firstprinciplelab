'use strict';

import { deepFreeze, sha256, stableStringify, versionsCompatible } from '../support/safe.js';
import { ContractViolationError, OperationNotFoundError, ServiceNotFoundError } from '../errors/MicroserviceError.js';
import { ServiceDefinition } from './ServiceDefinition.js';

export class ContractRegistry {
  constructor(options = {}) {
    this.maxServices = Math.max(1, Number(options.maxServices) || 10_000);
    this.maxOperationsPerService = Math.max(1, Number(options.maxOperationsPerService) || 10_000);
    this.compatibility = options.compatibility || 'major';
    this.services = new Map();
    this.frozen = false;
    this.generation = 0;
  }

  register(input, options = {}) {
    this.assertMutable();
    const definition = input instanceof ServiceDefinition ? input : new ServiceDefinition(input.name, input);
    if (definition.operations.size > this.maxOperationsPerService) throw new ContractViolationError(`Service '${definition.name}' exceeds ${this.maxOperationsPerService} operations.`, { code: 'MICROSERVICE_OPERATION_LIMIT' });
    if (!this.services.has(definition.name) && this.services.size >= this.maxServices) throw new ContractViolationError(`Service registry exceeds ${this.maxServices} services.`, { code: 'MICROSERVICE_SERVICE_LIMIT' });
    const existing = this.services.get(definition.name);
    if (existing && options.replace !== true) throw new ContractViolationError(`Service '${definition.name}' is already registered.`, { code: 'MICROSERVICE_SERVICE_DUPLICATE' });
    if (existing && options.compatibility !== false && !versionsCompatible(existing.version, definition.version, this.compatibility)) throw new ContractViolationError(`Service '${definition.name}' version ${definition.version} is incompatible with ${existing.version}.`, { code: 'MICROSERVICE_SERVICE_VERSION_INCOMPATIBLE' });
    this.services.set(definition.name, definition);
    this.generation++;
    return definition;
  }

  unregister(name) { this.assertMutable(); const removed = this.services.delete(String(name)); if (removed) this.generation++; return removed; }
  service(name, options = {}) { const value = this.services.get(String(name)); if (!value && options.required !== false) throw new ServiceNotFoundError(name); return value || null; }
  operation(service, operation, options = {}) { const definition = this.service(service, options); const value = definition?.operation(operation); if (!value && options.required !== false) throw new OperationNotFoundError(service, operation); return value || null; }
  list() { return [...this.services.values()].sort((a, b) => a.name.localeCompare(b.name)); }
  freeze() { this.frozen = true; return this; }
  assertMutable() { if (this.frozen) throw new ContractViolationError('Microservice contracts are frozen.', { code: 'MICROSERVICE_CONTRACTS_FROZEN' }); }
  manifest() {
    const services = this.list().map((definition) => definition.toJSON());
    const stable = { schema: 'rawnode.microservice.manifest/v1', generation: this.generation, services };
    return deepFreeze({ ...stable, fingerprint: sha256(stableStringify(stable)) });
  }
  snapshot() { return { frozen: this.frozen, generation: this.generation, serviceCount: this.services.size, operationCount: this.list().reduce((sum, service) => sum + service.operations.size, 0), fingerprint: this.manifest().fingerprint }; }
}

export default ContractRegistry;
